import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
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
  FileText,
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
import { isPdfAttachment, pickReceiptAttachment } from '../utils/attachmentPicker';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';
import { useLanguage } from '../i18n/useLanguage';

type ActiveSection = 'pendapatan' | 'perbelanjaan' | 'hutang' | 'analitik';
type ActiveExpenseSubTab = 'komitmen' | 'perbelanjaan' | 'loan';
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

const CYCLE_OPTIONS: { value: BillingCycle; label: string; labelMs: string }[] = [
  { value: 'monthly', label: 'Monthly', labelMs: 'Bulanan' },
  { value: 'yearly', label: 'Yearly', labelMs: 'Tahunan' },
  { value: 'quarterly', label: 'Quarterly', labelMs: 'Suku Tahun' },
  { value: 'weekly', label: 'Weekly', labelMs: 'Mingguan' },
];

const STATUS_OPTIONS: { value: SubscriptionStatus; label: string; labelMs: string }[] = [
  { value: 'active', label: 'Active', labelMs: 'Aktif' },
  { value: 'paused', label: 'Paused', labelMs: 'Dijeda' },
  { value: 'cancelled', label: 'Cancelled', labelMs: 'Dibatalkan' },
];

const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Business',
  'Investment',
  'Bonus',
  'Other',
];

const EXPENSE_CATEGORIES = [
  'Food',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Health',
  'Entertainment',
  'Other',
];

const CUSTOM_EXPENSE_CATEGORIES_KEY = 'myrutin_custom_expense_categories';
const LOAN_MARKER_PREFIX = '__loan__|';
const LOAN_MARKER_ONLY = '__loan__';

function isLoanSubscription(sub: Subscription): boolean {
  const pm = sub.paymentMethod ?? '';
  return pm === LOAN_MARKER_ONLY || pm.startsWith(LOAN_MARKER_PREFIX);
}

function getDisplayPaymentMethod(raw: string | null | undefined): string {
  const pm = raw ?? '';
  if (pm === LOAN_MARKER_ONLY) return '';
  if (pm.startsWith(LOAN_MARKER_PREFIX)) {
    return pm.slice(LOAN_MARKER_PREFIX.length);
  }
  return pm;
}

function encodePaymentMethod(displayValue: string, isLoan: boolean): string | null {
  const trimmed = displayValue.trim();
  if (!isLoan) return trimmed || null;
  return trimmed ? `${LOAN_MARKER_PREFIX}${trimmed}` : LOAN_MARKER_ONLY;
}

export function SubscriptionsScreen() {
  const { isDark, colors } = useThemeColors();
  const { pick } = useLanguage();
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
  } = useScreenRefresh('Finance');

  // Shared Category Filters
  const [selectedIncomeCategoryFilter, setSelectedIncomeCategoryFilter] =
    useState<string>('All');
  const [selectedCategoryFilter, setSelectedCategoryFilter] =
    useState<string>('All');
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
    if (!trimmed || trimmed === 'Other' || EXPENSE_CATEGORIES.includes(trimmed)) {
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

    if (
      requestedTab === 'komitmen' ||
      requestedTab === 'perbelanjaan' ||
      requestedTab === 'loan'
    ) {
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
  const [incCategory, setIncCategory] = useState('Salary');
  const [customIncCategory, setCustomIncCategory] = useState('');
  const [incomeDate, setIncomeDate] = useState(getLocalDateString());
  const [incNotes, setIncNotes] = useState('');
  const [incReceiptUri, setIncReceiptUri] = useState<string | null>(null);
  const [incReceiptName, setIncReceiptName] = useState<string | null>(null);
  const [initialIncForm, setInitialIncForm] = useState('');

  // --- Senarai Komitmen / Loan Modal State ---
  const [subModalVisible, setSubModalVisible] = useState(false);
  const [subIsLoan, setSubIsLoan] = useState(false);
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
  const [expCategory, setExpCategory] = useState('Food');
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
        selectedIncomeCategoryFilter !== 'All' &&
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
    const set = new Set<string>(['All']);
    for (const inc of incomes) {
      if (inc.category) set.add(inc.category);
    }
    return Array.from(set);
  }, [incomes]);

  // 2. Commitments & Loans
  const todayIsoForSubs = getLocalDateString();

  const commitmentSubscriptions = useMemo(
    () => subscriptions.filter((s) => !isLoanSubscription(s)),
    [subscriptions]
  );

  const loanSubscriptions = useMemo(
    () => subscriptions.filter((s) => isLoanSubscription(s)),
    [subscriptions]
  );

  const activeCurrentCommitments = useMemo(
    () =>
      commitmentSubscriptions.filter(
        (s) => s.status === 'active' && !isSubscriptionExpired(s, todayIsoForSubs)
      ),
    [commitmentSubscriptions, todayIsoForSubs]
  );

  const activeCurrentLoans = useMemo(
    () =>
      loanSubscriptions.filter(
        (s) => s.status === 'active' && !isSubscriptionExpired(s, todayIsoForSubs)
      ),
    [loanSubscriptions, todayIsoForSubs]
  );

  const isViewingLoanTab = activeSubTab === 'loan';
  const scopedRecurringSubs = isViewingLoanTab
    ? loanSubscriptions
    : commitmentSubscriptions;

  const activeCurrentSubscriptions = isViewingLoanTab
    ? activeCurrentLoans
    : activeCurrentCommitments;

  const historicalOrInactiveSubscriptions = useMemo(
    () =>
      scopedRecurringSubs
        .filter(
          (s) => s.status !== 'active' || isSubscriptionExpired(s, todayIsoForSubs)
        )
        .slice()
        .sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? '')),
    [scopedRecurringSubs, todayIsoForSubs]
  );

  const filteredSubscriptions = useMemo(() => {
    if (!selectedDateRange) return activeCurrentSubscriptions;
    return scopedRecurringSubs.filter((s) =>
      isSubscriptionActiveInRange(s, selectedDateRange.startDate, selectedDateRange.endDate)
    );
  }, [scopedRecurringSubs, activeCurrentSubscriptions, selectedDateRange]);

  // Combined monthly total across Commitments + Loans (used for Total Spending card)
  const { monthlyTotal } = useMemo(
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

  // Scoped monthly & yearly total for the active tab (Commitments OR Loan)
  const { monthlyTotal: scopedMonthlyTotal, yearlyTotal: scopedYearlyTotal } = useMemo(
    () =>
      selectedDateRange
        ? calculateSubscriptionTotalsForRange(
            scopedRecurringSubs,
            selectedDateRange.startDate,
            selectedDateRange.endDate
          )
        : calculateSubscriptionTotals(scopedRecurringSubs, todayIsoForSubs, false),
    [scopedRecurringSubs, selectedDateRange, todayIsoForSubs]
  );

  // 3. Perbelanjaan
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedDateRange && !isDateInRange(e.expenseDate, selectedDateRange)) {
        return false;
      }
      if (selectedCategoryFilter !== 'All' && e.category !== selectedCategoryFilter) {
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
    const baseWithoutOther = EXPENSE_CATEGORIES.filter((c) => c !== 'Other');
    const customSet = new Set<string>();
    for (const c of savedCustomExpenseCategories) {
      if (c && c !== 'Other' && !baseWithoutOther.includes(c)) {
        customSet.add(c);
      }
    }
    for (const e of expenses) {
      const c = e.category?.trim();
      if (c && c !== 'Other' && !baseWithoutOther.includes(c)) {
        customSet.add(c);
      }
    }
    return [...baseWithoutOther, ...Array.from(customSet), 'Other'];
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
      selectedCategoryFilter !== 'All' &&
      !expenseCategoryCountMap.has(selectedCategoryFilter)
    ) {
      setSelectedCategoryFilter('All');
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
        if (debtStatusFilter === 'unsettled' && d.isSettled) return false;
        if (debtStatusFilter === 'settled' && !d.isSettled) return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        if (a.isSettled !== b.isSettled) return a.isSettled ? 1 : -1;
        return b.debtDate.localeCompare(a.debtDate);
      });
  }, [debtsByCurrentType, debtStatusFilter]);

  const debtMetrics = useMemo(() => {
    const remainingTotal = debtsByCurrentType
      .filter((d) => !d.isSettled)
      .reduce((sum, d) => sum + Math.max(0, d.amount - d.paidAmount), 0);

    const grossTotal = debtsByCurrentType.reduce((sum, d) => sum + d.amount, 0);
    return { remainingTotal, grossTotal };
  }, [debtsByCurrentType]);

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
    setIncCategory('Salary');
    setCustomIncCategory('');
    setIncomeDate(defaultDate);
    setIncNotes('');
    setIncReceiptUri(null);
    setIncReceiptName(null);
    setInitialIncForm(
      JSON.stringify({
        sourceName: '',
        incAmountText: '',
        incCategory: 'Salary',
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
      : 'Other';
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

  const showFileTooLargeError = () => {
    const title = pick('File Too Large', 'Saiz Fail Terlalu Besar');
    const msg = pick(
      'Images and PDF files must not exceed 3 MB.',
      'Fail gambar dan PDF tidak boleh melebihi 3 MB.'
    );
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`${title}\n\n${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const renderAttachmentThumbnail = (uri: string, name?: string | null) => {
    if (isPdfAttachment(uri, name)) {
      return (
        <View className="w-12 h-12 rounded-lg bg-red-500/10 border border-red-500/25 items-center justify-center">
          <FileText size={20} color={colors.danger} />
          <Text className="text-[9px] font-bold text-red-600 dark:text-red-400 mt-0.5">
            PDF
          </Text>
        </View>
      );
    }
    return (
      <Image
        source={{ uri }}
        className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
        resizeMode="cover"
      />
    );
  };

  const handlePickIncReceipt = async () => {
    try {
      const picked = await pickReceiptAttachment(`slip-${formatDisplayDate(incomeDate)}.jpg`);
      if (picked) {
        setIncReceiptUri(picked.uri);
        setIncReceiptName(picked.name);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
        showFileTooLargeError();
      }
    }
  };

  const handleSaveInc = () => {
    const amount = Number.parseFloat(incAmountText);
    if (!sourceName.trim() || Number.isNaN(amount) || amount <= 0) return;

    const resolvedCategory =
      incCategory === 'Other' && customIncCategory.trim()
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

  // ================= HANDLERS: COMMITMENTS & LOANS =================
  const openCreateSubModal = (asLoan: boolean = false) => {
    setSubIsLoan(asLoan);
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
    const initIsLoan = isLoanSubscription(sub);
    const initPaymentMethod = getDisplayPaymentMethod(sub.paymentMethod);
    const initPaid = Boolean(currentCyclePayment);
    const initReceiptUri = currentCyclePayment?.receiptUri ?? null;
    const initReceiptName = currentCyclePayment?.receiptName ?? null;

    setSubIsLoan(initIsLoan);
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
      const picked = await pickReceiptAttachment(
        `commitment-receipt-${getLocalDateString()}.jpg`
      );
      if (picked) {
        setSubReceiptUri(picked.uri);
        setSubReceiptName(picked.name);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
        showFileTooLargeError();
      }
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
      paymentMethod: encodePaymentMethod(paymentMethod, subIsLoan),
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
        paymentMethod: encodePaymentMethod(paymentMethod, subIsLoan),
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
        paymentMethod: encodePaymentMethod(paymentMethod, subIsLoan),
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
        paymentMethod: encodePaymentMethod(paymentMethod, subIsLoan),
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
    setExpCategory('Food');
    setCustomCategory('');
    setExpenseDate(defaultDate);
    setReceiptUri(null);
    setReceiptName(null);
    setInitialExpForm(
      JSON.stringify({
        itemName: '',
        expAmountText: '',
        expCategory: 'Food',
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
    const initCat = knownInList ? exp.category : 'Other';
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
      const picked = await pickReceiptAttachment(
        `receipt-${formatDisplayDate(expenseDate)}.jpg`
      );
      if (picked) {
        setReceiptUri(picked.uri);
        setReceiptName(picked.name);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
        showFileTooLargeError();
      }
    }
  };

  const handleSaveExp = () => {
    const amount = Number.parseFloat(expAmountText);
    if (!itemName.trim() || Number.isNaN(amount) || amount <= 0) return;

    const resolvedCategory =
      expCategory === 'Other' && customCategory.trim()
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
    const defaultDate = getLocalDateString();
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
      const picked = await pickReceiptAttachment(
        `debt-proof-${getLocalDateString()}.jpg`
      );
      if (picked) {
        setLatestEditReceiptUri(picked.uri);
        setLatestEditReceiptName(picked.name);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
        showFileTooLargeError();
      }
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
      const picked = await pickReceiptAttachment(
        `debt-proof-${formatDisplayDate(debtDate)}.jpg`
      );
      if (picked) {
        setDebtReceiptUri(picked.uri);
        setDebtReceiptName(picked.name);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
        showFileTooLargeError();
      }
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
      ? pick(
          `${incomes.length} ${incomes.length === 1 ? 'income' : 'incomes'}`,
          `${incomes.length} pendapatan`
        )
      : activeSection === 'analitik'
      ? pick('Cash flow analytics', 'Analitik aliran tunai')
      : activeSection === 'hutang'
      ? activeDebtTab === 'memberi'
        ? pick(
            `${unsettledGivenCount} unsettled lent`,
            `${unsettledGivenCount} beri hutang belum selesai`
          )
        : pick(
            `${unsettledTakenCount} unsettled owed`,
            `${unsettledTakenCount} hutang belum selesai`
          )
      : activeSubTab === 'komitmen'
      ? pick(
          `${activeCurrentCommitments.length} active ${activeCurrentCommitments.length === 1 ? 'commitment' : 'commitments'}`,
          `${activeCurrentCommitments.length} komitmen aktif`
        )
      : activeSubTab === 'loan'
      ? pick(
          `${activeCurrentLoans.length} active ${activeCurrentLoans.length === 1 ? 'loan' : 'loans'}`,
          `${activeCurrentLoans.length} pinjaman aktif`
        )
      : pick(
          `${expenses.length} ${expenses.length === 1 ? 'expense' : 'expenses'}`,
          `${expenses.length} perbelanjaan`
        );

  const handlePressFab = () => {
    if (activeSection === 'pendapatan') {
      openCreateIncModal();
    } else if (activeSection === 'hutang') {
      openCreateDebtModal();
    } else if (activeSubTab === 'komitmen') {
      openCreateSubModal(false);
    } else if (activeSubTab === 'loan') {
      openCreateSubModal(true);
    } else {
      openCreateExpModal();
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]" edges={['top']}>
      <SyncStatusHeader title={pick('Finance', 'Kewangan')} subtitle={headerSubtitle} />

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
              {pick('Income', 'Pendapatan')}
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
              {pick('Spending', 'Pengeluaran')}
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
              {pick('Debts', 'Hutang')}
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
              {pick('Analytics', 'Analitik')}
            </Text>
          </Pressable>
        </View>

        {/* 2. Month & Year Selector Bar — top of Income & Spending */}
        {activeSection === 'pendapatan' ||
        activeSection === 'perbelanjaan' ? (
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
                {pick('Total Spending', 'Jumlah Pengeluaran')}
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
                  {pick('Expenses', 'Perbelanjaan')}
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
                className={`flex-1 py-1.5 px-2 rounded-lg items-center justify-center flex-row gap-1.5 ${
                  activeSubTab === 'komitmen'
                    ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                    : ''
                }`}
              >
                <Text
                  numberOfLines={1}
                  className={`text-[13px] font-semibold ${
                    activeSubTab === 'komitmen'
                      ? 'text-zinc-900 dark:text-[#F4F4F5]'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {pick('Commitments', 'Komitmen')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[12px] text-zinc-400 dark:text-zinc-500"
                >
                  {activeCurrentCommitments.length}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setActiveSubTab('loan')}
                className={`flex-1 py-1.5 px-2 rounded-lg items-center justify-center flex-row gap-1.5 ${
                  activeSubTab === 'loan'
                    ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                    : ''
                }`}
              >
                <Text
                  numberOfLines={1}
                  className={`text-[13px] font-semibold ${
                    activeSubTab === 'loan'
                      ? 'text-zinc-900 dark:text-[#F4F4F5]'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {pick('Loan', 'Pinjaman')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[12px] text-zinc-400 dark:text-zinc-500"
                >
                  {activeCurrentLoans.length}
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
                {pick('Lent', 'Memberi Hutang')}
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
                {pick('Owed', 'Berhutang')}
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
                      ? pick(
                          `On ${formatDateRangeLabel(selectedDateRange)}`,
                          `Pada ${formatDateRangeLabel(selectedDateRange)}`
                        )
                      : formatDateRangeLabel(selectedDateRange)
                    : selectedIncomeCategoryFilter !== 'All'
                    ? pick(
                        `Category: ${selectedIncomeCategoryFilter}`,
                        `Kategori: ${selectedIncomeCategoryFilter}`
                      )
                    : pick('Total Income', 'Jumlah Pendapatan')}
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
                  {pick("This Month's Income", 'Pendapatan Bulan Ini')}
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
                        {cat === 'All' ? pick('All', 'Semua') : cat}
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
                    ? pick(
                        `Income (${formatDateRangeLabel(selectedDateRange)})`,
                        `Pendapatan (${formatDateRangeLabel(selectedDateRange)})`
                      )
                    : pick('Income', 'Pendapatan')}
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
                      ? pick(
                          `No income in ${formatDateRangeLabel(selectedDateRange)}`,
                          `Tiada pendapatan pada ${formatDateRangeLabel(selectedDateRange)}`
                        )
                      : pick('No income recorded yet', 'Belum ada rekod pendapatan')}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {pick('Tap + to add income.', 'Tekan + untuk tambah pendapatan.')}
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
                                  {pick('Today', 'Hari Ini')}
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
                    ? pick('Remaining to Collect', 'Baki Untuk Dikutip')
                    : pick('Remaining to Pay', 'Baki Untuk Dibayar')}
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
                    ? pick('Total Lent', 'Jumlah Memberi Hutang')
                    : pick('Total Owed', 'Jumlah Berhutang')}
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
                    { key: 'all', label: pick('All', 'Semua') },
                    { key: 'unsettled', label: pick('Unsettled', 'Belum Selesai') },
                    { key: 'settled', label: pick('Settled', 'Selesai') },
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
                    ? pick('Lent', 'Memberi Hutang')
                    : pick('Owed', 'Berhutang')}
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
                      ? pick('No lent records', 'Tiada rekod memberi hutang')
                      : pick('No owed records', 'Tiada rekod berhutang')}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {pick('Tap + to add a record.', 'Tekan + untuk tambah rekod.')}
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
                                    {pick('Settled', 'Selesai')}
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
                                  {pick('Due:', 'Tamat:')} {formatDisplayDate(debt.dueDate)}
                                  {dueDays !== null
                                    ? dueDays < 0
                                      ? pick(
                                          ` (${Math.abs(dueDays)}d overdue)`,
                                          ` (lewat ${Math.abs(dueDays)} hari)`
                                        )
                                      : dueDays === 0
                                      ? pick(' (Today)', ' (Hari Ini)')
                                      : pick(` (in ${dueDays}d)`, ` (dalam ${dueDays} hari)`)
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
                                  {pick('Paid', 'Dibayar')} {formatCurrency(debt.paidAmount)} / {formatCurrency(debt.amount)}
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
                                {pick('Remaining', 'Baki')}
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
        ) : activeSubTab === 'komitmen' || activeSubTab === 'loan' ? (
          /* ================= SECTION 2A: COMMITMENTS / LOANS LIST ================= */
          <>
            {/* Dual-Metric Summary */}
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row overflow-hidden">
              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  {isViewingLoanTab
                    ? pick('Monthly Loans', 'Pinjaman Bulanan')
                    : pick('Monthly Commitments', 'Komitmen Bulanan')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-1"
                >
                  {formatCurrency(scopedMonthlyTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  {pick('Yearly Estimate', 'Anggaran Tahunan')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(scopedYearlyTotal)}
                </Text>
              </View>
            </View>

            {/* Commitments / Loans List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? isViewingLoanTab
                      ? pick(
                          `Loans (${formatDateRangeLabel(selectedDateRange)})`,
                          `Pinjaman (${formatDateRangeLabel(selectedDateRange)})`
                        )
                      : pick(
                          `Commitments (${formatDateRangeLabel(selectedDateRange)})`,
                          `Komitmen (${formatDateRangeLabel(selectedDateRange)})`
                        )
                    : isViewingLoanTab
                    ? pick('Loans', 'Pinjaman')
                    : pick('Commitments', 'Komitmen')}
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
                      ? isViewingLoanTab
                        ? pick(
                            `No loans in ${formatDateRangeLabel(selectedDateRange)}`,
                            `Tiada pinjaman pada ${formatDateRangeLabel(selectedDateRange)}`
                          )
                        : pick(
                            `No commitments in ${formatDateRangeLabel(selectedDateRange)}`,
                            `Tiada komitmen pada ${formatDateRangeLabel(selectedDateRange)}`
                          )
                      : isViewingLoanTab
                      ? pick('No loans recorded', 'Belum ada rekod pinjaman')
                      : pick('No commitments recorded', 'Belum ada rekod komitmen')}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {selectedDateRange
                      ? pick('Switch month or tap +.', 'Tukar bulan atau tekan +.')
                      : isViewingLoanTab
                      ? pick('Tap + to add a loan.', 'Tekan + untuk tambah pinjaman.')
                      : pick('Tap + to add a commitment.', 'Tekan + untuk tambah komitmen.')}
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
                        ? pick(
                            `Starts ${formatDisplayDate(sub.startDate)} · Ongoing`,
                            `Mula ${formatDisplayDate(sub.startDate)} · Berterusan`
                          )
                        : sub.endDate
                        ? pick(
                            `Until ${formatDisplayDate(sub.endDate)}`,
                            `Sehingga ${formatDisplayDate(sub.endDate)}`
                          )
                        : pick('Ongoing', 'Berterusan');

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
                                    {pick('Paid', 'Dibayar')}
                                  </Text>
                                </View>
                              ) : isInactive ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {sub.status === 'paused'
                                      ? pick('Paused', 'Dijeda')
                                      : pick('Cancelled', 'Dibatalkan')}
                                  </Text>
                                </View>
                              ) : isExpired ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {pick('Ended', 'Tamat')}
                                  </Text>
                                </View>
                              ) : days === 0 ? (
                                <View className="px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20">
                                  <Text className="text-[12px] font-medium text-red-600 dark:text-red-400">
                                    {pick('Today', 'Hari Ini')}
                                  </Text>
                                </View>
                              ) : days !== null && days > 0 && days <= 3 ? (
                                <View className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20">
                                  <Text className="text-[12px] font-medium text-amber-700 dark:text-amber-400">
                                    {pick(
                                      `In ${days} ${days === 1 ? 'day' : 'days'}`,
                                      `Dalam ${days} hari`
                                    )}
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
                              {getDisplayPaymentMethod(sub.paymentMethod) ? ` · ${getDisplayPaymentMethod(sub.paymentMethod)}` : ''}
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
                            {(() => {
                              const opt = CYCLE_OPTIONS.find((c) => c.value === sub.billingCycle);
                              return opt ? pick(opt.label, opt.labelMs) : sub.billingCycle;
                            })()}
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
                    {isViewingLoanTab
                      ? pick('Past / Ended Loans', 'Pinjaman Lama / Tamat')
                      : pick('Past / Ended Commitments', 'Komitmen Lama / Tamat')}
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
                        ? pick(
                            `Until ${formatDisplayDate(sub.endDate)}`,
                            `Sehingga ${formatDisplayDate(sub.endDate)}`
                          )
                        : sub.startDate
                        ? pick(
                            `Started ${formatDisplayDate(sub.startDate)}`,
                            `Mula ${formatDisplayDate(sub.startDate)}`
                          )
                        : pick('Ongoing', 'Berterusan');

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
                                      ? pick('Paused', 'Dijeda')
                                      : pick('Cancelled', 'Dibatalkan')
                                    : pick('Past Bill', 'Bil Lama')}
                                </Text>
                              </View>
                            </View>
                            <Text
                              numberOfLines={1}
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13px] text-zinc-500 dark:text-zinc-500 mt-0.5"
                            >
                              {periodLabel}
                              {getDisplayPaymentMethod(sub.paymentMethod) ? ` · ${getDisplayPaymentMethod(sub.paymentMethod)}` : ''}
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
                            {(() => {
                              const opt = CYCLE_OPTIONS.find((c) => c.value === sub.billingCycle);
                              return opt ? pick(opt.label, opt.labelMs) : sub.billingCycle;
                            })()}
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
                      ? pick(
                          `On ${formatDateRangeLabel(selectedDateRange)}`,
                          `Pada ${formatDateRangeLabel(selectedDateRange)}`
                        )
                      : formatDateRangeLabel(selectedDateRange)
                    : selectedCategoryFilter !== 'All'
                    ? pick(
                        `Category: ${selectedCategoryFilter}`,
                        `Kategori: ${selectedCategoryFilter}`
                      )
                    : pick('Total Expenses', 'Jumlah Perbelanjaan')}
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
                  {pick("This Month's Expenses", 'Perbelanjaan Bulan Ini')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(expenseMetrics.monthTotal)}
                </Text>
              </View>
            </View>

            {/* Category Filter Bar: All + Funnel Button */}
            <View className="flex-row items-center gap-1.5 py-0.5">
              <Pressable
                onPress={() => setSelectedCategoryFilter('All')}
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 shrink-0 ${
                  selectedCategoryFilter === 'All'
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                }`}
              >
                <Text
                  className={`text-[13.5px] font-semibold ${
                    selectedCategoryFilter === 'All'
                      ? 'text-white dark:text-[#0A0A0B]'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {pick('All', 'Semua')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[12px] ${
                    selectedCategoryFilter === 'All'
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
                accessibilityLabel={pick(
                  'Filter by expense category',
                  'Tapis ikut kategori perbelanjaan'
                )}
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 flex-shrink min-w-0 ${
                  selectedCategoryFilter !== 'All'
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                }`}
              >
                <Funnel
                  size={13}
                  color={
                    selectedCategoryFilter !== 'All'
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
                    selectedCategoryFilter !== 'All'
                      ? 'text-white dark:text-[#0A0A0B]'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {selectedCategoryFilter !== 'All'
                    ? selectedCategoryFilter
                    : pick('Category', 'Kategori')}
                </Text>
                {selectedCategoryFilter !== 'All' ? (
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
                    selectedCategoryFilter !== 'All'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.icon
                  }
                  strokeWidth={2}
                />
              </Pressable>
            </View>

            {/* Expenses List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? pick(
                        `Expenses (${formatDateRangeLabel(selectedDateRange)})`,
                        `Perbelanjaan (${formatDateRangeLabel(selectedDateRange)})`
                      )
                    : pick('Expenses', 'Perbelanjaan')}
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
                      ? pick(
                          `No expenses in ${formatDateRangeLabel(selectedDateRange)}`,
                          `Tiada perbelanjaan pada ${formatDateRangeLabel(selectedDateRange)}`
                        )
                      : pick('No expenses recorded yet', 'Belum ada rekod perbelanjaan')}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {pick('Tap + to add an expense.', 'Tekan + untuk tambah perbelanjaan.')}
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
                                  {pick('Today', 'Hari Ini')}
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
                                      {pick('Receipt', 'Resit')}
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

      {/* ================= MODAL 0: ADD / EDIT INCOME ================= */}
      <FormModal
        visible={incModalVisible}
        title={
          editingIncId
            ? pick('Edit Income', 'Edit Pendapatan')
            : pick('New Income', 'Pendapatan Baharu')
        }
        onClose={() => setIncModalVisible(false)}
        onSave={handleSaveInc}
        onDelete={
          editingIncId
            ? () =>
                setPendingDelete({
                  title: pick('Delete Income Record?', 'Padam Rekod Pendapatan?'),
                  message: pick(
                    `Income record "${sourceName.trim() || 'this'}" will be deleted. Are you sure?`,
                    `Rekod pendapatan "${sourceName.trim() || 'ini'}" akan dipadam. Anda pasti?`
                  ),
                  onConfirm: () => {
                    deleteIncome(editingIncId);
                    setEditingIncId(null);
                    setIncModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel={pick('Delete Income', 'Padam Pendapatan')}
        hasUnsavedChanges={hasUnsavedIncChanges}
      >
              {/* 1. Income Source */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Income Source', 'Sumber Pendapatan')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={sourceName}
                onChangeText={setSourceName}
                placeholder={pick(
                  'e.g., Monthly Salary, Web Project, Dividends',
                  'cth., Gaji Bulanan, Projek Web, Dividen'
                )}
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 2. Amount & Date (dd/mm/yyyy) */}
              <View className="flex-row items-end gap-3 mb-3">
                <View className="flex-1">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {pick('Amount (RM)', 'Jumlah (RM)')}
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
                    label={pick('Date', 'Tarikh')}
                    value={incomeDate}
                    onChange={setIncomeDate}
                  />
                </View>
              </View>

              {/* 3. Category */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Category', 'Kategori')}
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

              {incCategory === 'Other' ? (
                <TextInput
                  placeholderTextColor={colors.placeholder}
                  value={customIncCategory}
                  onChangeText={setCustomIncCategory}
                  placeholder={pick(
                    'Custom category name (optional)...',
                    'Nama kategori lain (pilihan)...'
                  )}
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                />
              ) : null}

              {/* 4. Notes (Optional) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Notes (Optional)', 'Nota (Pilihan)')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={incNotes}
                onChangeText={setIncNotes}
                placeholder={pick(
                  'e.g., Deposited to Maybank / Client ABC',
                  'cth., Masuk ke Maybank / Klien ABC'
                )}
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 5. Slip / Proof of Receipt (Optional) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Slip / Proof of Receipt (Optional)', 'Slip / Bukti Penerimaan (Pilihan)')}
              </Text>

              {incReceiptUri ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-5 flex-row items-center justify-between gap-3">
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: incReceiptUri,
                        title: sourceName || pick('Slip Preview', 'Pratonton Slip'),
                        date: formatDisplayDate(incomeDate),
                      })
                    }
                    className="flex-row items-center gap-3 flex-1 min-w-0"
                  >
                    {renderAttachmentThumbnail(incReceiptUri, incReceiptName)}
                    <View className="flex-1 min-w-0">
                      <Text
                        numberOfLines={1}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {incReceiptName || pick('Slip attached', 'Slip dilampirkan')}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                          {isPdfAttachment(incReceiptUri, incReceiptName)
                            ? pick('Tap to view PDF', 'Tekan untuk lihat PDF')
                            : pick('Tap to view full image', 'Tekan untuk lihat gambar penuh')}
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
                        {pick('Change', 'Tukar')}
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
                    {pick('Upload Image / PDF (Max 3 MB)', 'Muat Naik Gambar / PDF (Maks 3 MB)')}
                  </Text>
                </Pressable>
              )}
      </FormModal>

      {/* ================= MODAL 1: COMMITMENT DETAILS / ADD / EDIT ================= */}
      <FormModal
        visible={subModalVisible}
        title={
          editingSubId
            ? subViewMode === 'view'
              ? subIsLoan
                ? pick('Loan', 'Pinjaman')
                : pick('Commitment', 'Komitmen')
              : subIsLoan
              ? pick('Edit Loan', 'Edit Pinjaman')
              : pick('Edit Commitment', 'Edit Komitmen')
            : subIsLoan
            ? pick('New Loan', 'Pinjaman Baharu')
            : pick('New Commitment', 'Komitmen Baharu')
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
        editLabel={pick('Edit', 'Edit')}
        onDelete={
          editingSubId && subViewMode === 'edit'
            ? () =>
                setPendingDelete({
                  title: subIsLoan
                    ? pick('Delete Loan?', 'Padam Pinjaman?')
                    : pick('Delete Commitment?', 'Padam Komitmen?'),
                  message: subIsLoan
                    ? pick(
                        `Loan "${serviceName.trim() || 'this'}" will be deleted. Are you sure?`,
                        `Pinjaman "${serviceName.trim() || 'ini'}" akan dipadam. Anda pasti?`
                      )
                    : pick(
                        `Commitment "${serviceName.trim() || 'this'}" will be deleted. Are you sure?`,
                        `Komitmen "${serviceName.trim() || 'ini'}" akan dipadam. Anda pasti?`
                      ),
                  onConfirm: () => {
                    deleteSubscription(editingSubId);
                    setEditingSubId(null);
                    setSubModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel={
          subIsLoan
            ? pick('Delete Loan', 'Padam Pinjaman')
            : pick('Delete Commitment', 'Padam Komitmen')
        }
        hasUnsavedChanges={hasUnsavedSubChanges}
      >
        {editingSubId && subViewMode === 'view' ? (
          /* ================= COMMITMENT VIEW & PAYMENT MODE (READ-ONLY) ================= */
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
              {/* 1. Start Date & End Date */}
              <View className="flex-row gap-3 mb-3.5 opacity-60">
                <View className="flex-1">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {pick('Start Date', 'Tarikh Mula')}
                  </Text>
                  <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[15px] text-zinc-500 dark:text-zinc-400"
                    >
                      {subStartDate ? formatDisplayDate(subStartDate) : pick('Ongoing', 'Berterusan')}
                    </Text>
                  </View>
                </View>

                <View className="flex-1">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {pick('End Date', 'Tarikh Tamat')}
                  </Text>
                  <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[15px] text-zinc-500 dark:text-zinc-400"
                    >
                      {subEndDate ? formatDisplayDate(subEndDate) : pick('No end date', 'Tiada tarikh tamat')}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 2. Commitment / Loan Name */}
              <View className="mb-3 opacity-60">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {subIsLoan
                    ? pick('Loan Name', 'Nama Pinjaman')
                    : pick('Commitment Name', 'Nama Komitmen')}
                </Text>
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                  <Text className="text-[15.5px] text-zinc-500 dark:text-zinc-400">
                    {serviceName || '-'}
                  </Text>
                </View>
              </View>

              {/* 3. Amount (RM) */}
              <View className="mb-3 opacity-60">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {pick('Amount (RM)', 'Jumlah (RM)')}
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

              {/* 4. Billing Cycle */}
              <View className="mb-5 opacity-60">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {pick('Billing Cycle', 'Kitaran Bil')}
                </Text>
                <View className="flex-row">
                  <View className="px-3.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428]">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                      {(() => {
                        const opt = CYCLE_OPTIONS.find((o) => o.value === billingCycle);
                        return opt ? pick(opt.label, opt.labelMs) : billingCycle;
                      })()}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* 5. Paid Checkbox */}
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
                  {pick('Paid', 'Dibayar')}
                </Text>
              </View>
              <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                {subCyclePaid
                  ? pick('Paid for this cycle', 'Dibayar untuk kitaran ini')
                  : pick('Not paid yet', 'Belum dibayar')}
              </Text>
            </Pressable>

            {/* 6. Upload Receipt */}
            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              {pick('Payment Receipt (Optional)', 'Resit Pembayaran (Pilihan)')}
            </Text>
            {subReceiptUri ? (
              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-2.5 mb-5 flex-row items-center gap-3">
                <Pressable
                  onPress={() =>
                    setPreviewReceipt({
                      uri: subReceiptUri,
                      title: serviceName.trim() || pick('Commitment Receipt', 'Resit Komitmen'),
                      date: formatDisplayDate(getLocalDateString()),
                    })
                  }
                >
                  {renderAttachmentThumbnail(subReceiptUri, subReceiptName)}
                </Pressable>

                <View className="flex-1 min-w-0">
                  <Text
                    numberOfLines={1}
                    className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                  >
                    {subReceiptName ?? pick('Receipt attached', 'Resit dilampirkan')}
                  </Text>
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: subReceiptUri,
                        title: serviceName.trim() || pick('Commitment Receipt', 'Resit Komitmen'),
                        date: formatDisplayDate(getLocalDateString()),
                      })
                    }
                    className="flex-row items-center gap-1 mt-0.5"
                  >
                    <Eye size={12} color={colors.icon} />
                    <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                      {pick('View receipt', 'Lihat resit')}
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => void handlePickSubReceipt()}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                >
                  <Text className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                    {pick('Change', 'Tukar')}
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
                  {pick('Upload Receipt (Image / PDF, Max 3 MB)', 'Muat Naik Resit (Gambar / PDF, Maks 3 MB)')}
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <>
              {/* Billing Cycle Segmented Tabs at Top */}
              <View className="flex-row p-1 rounded-xl bg-zinc-200/75 dark:bg-[#101012] border border-zinc-200/90 dark:border-[#242428] mb-3.5">
                {CYCLE_OPTIONS.map((opt) => {
                  const active = billingCycle === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setBillingCycle(opt.value)}
                      className={`flex-1 py-2 px-1.5 rounded-lg items-center justify-center ${
                        active
                          ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                          : ''
                      }`}
                    >
                      <Text
                        numberOfLines={1}
                        className={`text-[13px] font-semibold ${
                          active
                            ? 'text-zinc-900 dark:text-[#F4F4F5]'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {pick(opt.label, opt.labelMs)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {subIsLoan
                  ? pick('Loan Name', 'Nama Pinjaman')
                  : pick('Commitment Name', 'Nama Komitmen')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={serviceName}
                onChangeText={setServiceName}
                placeholder={
                  subIsLoan
                    ? pick(
                        'e.g., Car Loan, Housing Loan, Personal Loan, PTPTN',
                        'cth., Pinjaman Kereta, Pinjaman Rumah, Pinjaman Peribadi, PTPTN'
                      )
                    : pick(
                        'e.g., House Rent, Wi-Fi, Insurance, Netflix',
                        'cth., Sewa Rumah, Wi-Fi, Insurans, Netflix'
                      )
                }
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Amount (RM)', 'Jumlah (RM)')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                placeholder="55.00"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3.5"
              />

              {/* Optional Billing Period: differs between New Commitment vs Edit (Forward / All) */}
              {!editingSubId || subEditMode === 'all' ? (
                <View className="mb-3.5">
                  <View className="flex-row items-end gap-3">
                    <View className="flex-1 min-w-0">
                      <DatePickerField
                        label={pick('Start Date (Optional)', 'Tarikh Mula (Pilihan)')}
                        placeholder={pick('Ongoing', 'Berterusan')}
                        value={subStartDate}
                        onChange={setSubStartDate}
                        onClear={() => setSubStartDate(null)}
                        clearLabel={pick('Clear', 'Kosongkan')}
                      />
                    </View>
                    <View className="flex-1 min-w-0">
                      <DatePickerField
                        label={pick('End Date (Optional)', 'Tarikh Tamat (Pilihan)')}
                        placeholder={pick('No end date', 'Tiada tarikh tamat')}
                        value={subEndDate}
                        onChange={setSubEndDate}
                        onClear={() => setSubEndDate(null)}
                        clearLabel={pick('Clear', 'Kosongkan')}
                      />
                    </View>
                  </View>
                  <Text className="text-[13px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                    {pick('Leave empty if ongoing.', 'Biarkan kosong jika berterusan.')}
                  </Text>
                </View>
              ) : (
                <View className="mb-3.5">
                  <View className="flex-row items-end gap-3">
                    <View className="flex-1 min-w-0">
                      <DatePickerField
                        label={pick('Effective From', 'Berkuat Kuasa Dari')}
                        value={subEffectiveDate}
                        onChange={setSubEffectiveDate}
                      />
                    </View>
                    <View className="flex-1 min-w-0">
                      <DatePickerField
                        label={pick('End Date (Optional)', 'Tarikh Tamat (Pilihan)')}
                        placeholder={pick('No end date', 'Tiada tarikh tamat')}
                        value={subEndDate}
                        onChange={setSubEndDate}
                        onClear={() => setSubEndDate(null)}
                        clearLabel={pick('Clear', 'Kosongkan')}
                      />
                    </View>
                  </View>
                  <Text className="text-[13px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                    {pick(
                      `Billing records before ${formatDisplayDate(subEffectiveDate)} will remain unchanged.`,
                      `Rekod bil sebelum ${formatDisplayDate(subEffectiveDate)} tidak akan berubah.`
                    )}
                  </Text>
                </View>
              )}

              {editingSubId ? (
                <View className="mb-3.5">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {subIsLoan
                      ? pick('Loan Status', 'Status Pinjaman')
                      : pick('Commitment Status', 'Status Komitmen')}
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
                            {pick(opt.label, opt.labelMs)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Payment Method (Optional)', 'Kaedah Pembayaran (Pilihan)')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={paymentMethod}
                onChangeText={setPaymentMethod}
                placeholder={pick(
                  'e.g., Maybank Debit / Credit Card',
                  'cth., Kad Debit / Kredit Maybank'
                )}
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-4"
              />

              {/* Update Scope Options when editing a Commitment */}
              {editingSubId ? (
                <View className="mb-5">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                    {pick('Update Scope', 'Skop Kemas Kini')}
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
                          {pick('Update forward only', 'Kemas kini ke hadapan sahaja')}
                        </Text>
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-4">
                          {pick(
                            'Keep past bills unchanged and apply to future bills only.',
                            'Kekalkan bil lama dan guna pakai pada bil akan datang sahaja.'
                          )}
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
                          {pick('Edit all records', 'Edit semua rekod')}
                        </Text>
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-4">
                          {pick(
                            'Update all records including past bills.',
                            'Kemas kini semua rekod termasuk bil lama.'
                          )}
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
              ) : null}

          </>
        )}
      </FormModal>

      {/* ================= CONFIRM MODAL: EDIT ALL ================= */}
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
              {pick('Confirm Edit All?', 'Sahkan Edit Semua?')}
            </Text>
            <Text className="text-[14px] text-zinc-500 dark:text-zinc-400 mt-1.5 leading-5">
              {pick('Update all records for ', 'Kemas kini semua rekod untuk ')}
              <Text className="font-semibold text-zinc-800 dark:text-zinc-200">
                {serviceName.trim() || pick('this commitment', 'komitmen ini')}
              </Text>
              {pick(' including past bills?', ' termasuk bil lama?')}
            </Text>

            <View className="flex-row gap-2.5 mt-5">
              <Pressable
                onPress={() => setConfirmEditAllVisible(false)}
                className="flex-1 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] items-center"
              >
                <Text className="text-[14px] font-semibold text-zinc-700 dark:text-zinc-300">
                  {pick('Cancel', 'Batal')}
                </Text>
              </Pressable>

              <Pressable
                onPress={executeEditAllSub}
                className="flex-1 py-2.5 rounded-lg bg-amber-500 items-center"
              >
                <Text className="text-[14px] font-semibold text-[#0A0A0B]">
                  {pick('Yes, Edit All', 'Ya, Edit Semua')}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ================= MODAL 2: ADD / EDIT EXPENSE ================= */}
      <FormModal
        visible={expModalVisible}
        title={
          editingExpId
            ? pick('Edit Expense', 'Edit Perbelanjaan')
            : pick('New Expense', 'Perbelanjaan Baharu')
        }
        onClose={() => setExpModalVisible(false)}
        onSave={handleSaveExp}
        onDelete={
          editingExpId
            ? () =>
                setPendingDelete({
                  title: pick('Delete Expense?', 'Padam Perbelanjaan?'),
                  message: pick(
                    `Expense "${itemName.trim() || 'this'}" will be deleted. Are you sure?`,
                    `Perbelanjaan "${itemName.trim() || 'ini'}" akan dipadam. Anda pasti?`
                  ),
                  onConfirm: () => {
                    deleteExpense(editingExpId);
                    setEditingExpId(null);
                    setExpModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel={pick('Delete Expense', 'Padam Perbelanjaan')}
        hasUnsavedChanges={hasUnsavedExpChanges}
      >
              {/* 1. Date */}
              <View className="mb-3">
                <DatePickerField
                  label={pick('Date', 'Tarikh')}
                  value={expenseDate}
                  onChange={setExpenseDate}
                />
              </View>

              {/* 2. Expense Item */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Expense Item', 'Item Perbelanjaan')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={itemName}
                onChangeText={setItemName}
                placeholder={pick(
                  'e.g., Lunch, Petrol, Groceries',
                  'cth., Makan Tengah Hari, Minyak, Barangan Runcit'
                )}
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 3. Amount (RM) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Amount (RM)', 'Jumlah (RM)')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={expAmountText}
                onChangeText={setExpAmountText}
                keyboardType="decimal-pad"
                placeholder="15.50"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 4. Category */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Category', 'Kategori')}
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

              {expCategory === 'Other' ? (
                <TextInput
                  placeholderTextColor={colors.placeholder}
                  value={customCategory}
                  onChangeText={setCustomCategory}
                  placeholder={pick(
                    'Custom category name (optional)...',
                    'Nama kategori lain (pilihan)...'
                  )}
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                />
              ) : null}

              {/* 5. Receipt Attachment */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Receipt (Image / Attachment)', 'Resit (Gambar / Lampiran)')}
              </Text>

              {receiptUri ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-3.5 flex-row items-center justify-between gap-3">
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: receiptUri,
                        title: itemName || pick('Receipt Preview', 'Pratonton Resit'),
                        date: formatDisplayDate(expenseDate),
                      })
                    }
                    className="flex-row items-center gap-3 flex-1 min-w-0"
                  >
                    {renderAttachmentThumbnail(receiptUri, receiptName)}
                    <View className="flex-1 min-w-0">
                      <Text
                        numberOfLines={1}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {receiptName || pick('Receipt attached', 'Resit dilampirkan')}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                          {isPdfAttachment(receiptUri, receiptName)
                            ? pick('Tap to view PDF', 'Tekan untuk lihat PDF')
                            : pick('Tap to view full image', 'Tekan untuk lihat gambar penuh')}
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
                        {pick('Change', 'Tukar')}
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
                    {pick('Upload Image / PDF (Max 3 MB)', 'Muat Naik Gambar / PDF (Maks 3 MB)')}
                  </Text>
                </Pressable>
              )}
      </FormModal>

      {/* ================= MODAL 3: ADD / EDIT DEBT ================= */}
      <FormModal
        visible={debtModalVisible}
        title={
          selectedHistoryEntry
            ? pick('Update Details', 'Butiran Kemas Kini')
            : editingDebtId
            ? debtViewMode === 'view'
              ? debtType === 'given'
                ? pick('Lent', 'Memberi Hutang')
                : pick('Owed', 'Berhutang')
              : debtType === 'given'
              ? pick('Edit Lent Record', 'Edit Rekod Memberi Hutang')
              : pick('Edit Owed Record', 'Edit Rekod Berhutang')
            : debtType === 'given'
            ? pick('New Lent Record', 'Rekod Memberi Hutang Baharu')
            : pick('New Owed Record', 'Rekod Berhutang Baharu')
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
        editLabel={pick('Edit', 'Edit')}
        onDelete={
          selectedHistoryEntry
            ? isLatestHistoryEntry
              ? () =>
                  setPendingDelete({
                    title: pick('Delete Update History?', 'Padam Sejarah Kemas Kini?'),
                    message: pick(
                      `History record "${formatCurrency(
                        selectedHistoryEntry.previousValue,
                        editingDebt?.currency ?? 'MYR'
                      )} → ${formatCurrency(
                        selectedHistoryEntry.newValue,
                        editingDebt?.currency ?? 'MYR'
                      )}" will be deleted. Are you sure?`,
                      `Rekod sejarah "${formatCurrency(
                        selectedHistoryEntry.previousValue,
                        editingDebt?.currency ?? 'MYR'
                      )} → ${formatCurrency(
                        selectedHistoryEntry.newValue,
                        editingDebt?.currency ?? 'MYR'
                      )}" akan dipadam. Anda pasti?`
                    ),
                    onConfirm: () =>
                      handleDeleteLatestHistoryEntry(selectedHistoryEntry),
                  })
              : undefined
            : editingDebtId && debtViewMode === 'edit'
            ? () =>
                setPendingDelete({
                  title: pick('Delete Debt Record?', 'Padam Rekod Hutang?'),
                  message: pick(
                    `Debt record for "${personName.trim() || 'this'}" will be deleted. Are you sure?`,
                    `Rekod hutang untuk "${personName.trim() || 'ini'}" akan dipadam. Anda pasti?`
                  ),
                  onConfirm: () => {
                    deleteDebt(editingDebtId);
                    setSelectedHistoryId(null);
                    setEditingDebtId(null);
                    setDebtModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel={
          selectedHistoryEntry
            ? pick('Delete History', 'Padam Sejarah')
            : pick('Delete Debt', 'Padam Hutang')
        }
        hasUnsavedChanges={hasUnsavedDebtChanges}
      >
              {selectedHistoryEntry && editingDebt ? (
                /* ================= UPDATE DETAILS (LATEST EDITABLE, OLDER READ-ONLY) ================= */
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
                      {/* Amount Change */}
                      <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-4">
                        <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                          {selectedHistoryEntry.field === 'amount'
                            ? pick('Debt Amount', 'Jumlah Hutang')
                            : pick('Payment', 'Pembayaran')}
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
                          {/* New Value (RM) — editable only for the latest history entry */}
                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              {selectedHistoryEntry.field === 'amount'
                                ? pick('New Debt Amount (RM)', 'Jumlah Hutang Baharu (RM)')
                                : pick('Amount Paid (RM)', 'Jumlah Dibayar (RM)')}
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

                          {/* Notes */}
                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              {pick('Notes (Optional)', 'Nota (Pilihan)')}
                            </Text>
                            <TextInput
                              placeholderTextColor={colors.placeholder}
                              value={latestEditNote}
                              onChangeText={setLatestEditNote}
                              placeholder={pick(
                                'Write update notes...',
                                'Tulis nota kemas kini...'
                              )}
                              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5]"
                            />
                          </View>

                          {/* Proof / Receipt */}
                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              {pick('Proof / Receipt (Optional)', 'Bukti / Resit (Pilihan)')}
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
                                  {renderAttachmentThumbnail(latestEditReceiptUri, latestEditReceiptName)}
                                  <View className="flex-1 min-w-0">
                                    <Text
                                      numberOfLines={1}
                                      className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                                    >
                                      {latestEditReceiptName || pick('Proof attached', 'Bukti dilampirkan')}
                                    </Text>
                                    <View className="flex-row items-center gap-1 mt-1">
                                      <Eye size={12} color={colors.icon} />
                                      <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                                        {isPdfAttachment(latestEditReceiptUri, latestEditReceiptName)
                                          ? pick('Tap to view PDF', 'Tekan untuk lihat PDF')
                                          : pick('Tap to view full image', 'Tekan untuk lihat gambar penuh')}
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
                                      {pick('Change', 'Tukar')}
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
                                  {pick('Upload Image / PDF (Max 3 MB)', 'Muat Naik Gambar / PDF (Maks 3 MB)')}
                                </Text>
                              </Pressable>
                            )}
                          </View>
                        </>
                      ) : (
                        <>
                          {/* Previous history — view only (not editable) */}
                          {selectedHistoryEntry.note ? (
                            <View>
                              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                                {pick('Notes', 'Nota')}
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
                              {pick('Proof / Receipt', 'Bukti / Resit')}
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
                                    {pick('Tap to view full image', 'Tekan untuk lihat gambar penuh')}
                                  </Text>
                                </View>
                              </Pressable>
                            ) : (
                              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-3">
                                <Text className="text-[14px] text-zinc-400 dark:text-zinc-500">
                                  {pick('No receipt attached', 'Tiada resit dilampirkan')}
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
                /* View Mode (Disabled UI — non-interactive) */
                <View
                  pointerEvents="none"
                  style={
                    Platform.OS === 'web'
                      ? ({ userSelect: 'none', cursor: 'not-allowed' } as any)
                      : undefined
                  }
                >
                  {/* 1. Date */}
                  <View className="mb-3 opacity-60">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                      {pick('Date', 'Tarikh')}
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

                  {/* 2. Lender / Borrower Name */}
                  <View className="mb-3 opacity-60">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                      {debtType === 'given'
                        ? pick('Borrower Name (Who Owes)', 'Nama Peminjam (Yang Berhutang)')
                        : pick('Lender Name', 'Nama Pemberi Pinjaman')}
                    </Text>
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                      <Text className="text-[15.5px] text-zinc-500 dark:text-zinc-400">
                        {personName || '-'}
                      </Text>
                    </View>
                  </View>

                  {/* 3. Purpose (show if present, hide if empty) */}
                  {debtTitle.trim() ? (
                    <View className="mb-3 opacity-60">
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                        {pick('Purpose', 'Tujuan')}
                      </Text>
                      <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                        <Text className="text-[15.5px] text-zinc-500 dark:text-zinc-400">
                          {debtTitle.trim()}
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  {/* 4. Debt Amount (RM) */}
                  <View className="mb-3 opacity-60">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                      {pick('Debt Amount (RM)', 'Jumlah Hutang (RM)')}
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

                  {/* 5. Due Date (show if present, hide if empty) */}
                  {debtDueDate ? (
                    <View className="mb-3 opacity-60">
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                        {pick('Due Date', 'Tarikh Tamat')}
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
                  {/* 1. Date */}
                  <View className="mb-3">
                    <DatePickerField
                      label={pick('Date', 'Tarikh')}
                      value={debtDate}
                      onChange={setDebtDate}
                    />
                  </View>

                  {/* 2. Person / Party Name */}
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {debtType === 'given'
                      ? pick('Borrower Name (Who Owes)', 'Nama Peminjam (Yang Berhutang)')
                      : pick('Lender Name', 'Nama Pemberi Pinjaman')}
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={personName}
                    onChangeText={setPersonName}
                    placeholder={
                      debtType === 'given'
                        ? pick('e.g., Alex, Coworker, Sibling', 'cth., Ali, Rakan Sekerja, Adik')
                        : pick('e.g., Sister, Friend, Shop', 'cth., Kakak, Kawan, Kedai')
                    }
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                  />

                  {/* 3. Purpose */}
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {pick('Purpose (Optional)', 'Tujuan (Pilihan)')}
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={debtTitle}
                    onChangeText={setDebtTitle}
                    placeholder={pick(
                      'e.g., Emergency loan, Split dinner bill, Capital',
                      'cth., Pinjaman kecemasan, Kongsi bil makan, Modal'
                    )}
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                  />

                  {/* 4. Debt Amount (RM) */}
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {pick('Debt Amount (RM)', 'Jumlah Hutang (RM)')}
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

              {/* 5. Amount Paid (RM) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Amount Paid (RM)', 'Jumlah Dibayar (RM)')}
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
                        ? pick('Status: Settled (Paid in full)', 'Status: Selesai (Dibayar penuh)')
                        : pick('Remaining unpaid', 'Baki belum dibayar')}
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

              {/* 6. Due Date (Optional) — add / edit mode only */}
              {!editingDebtId || debtViewMode === 'edit' ? (
                <View className="mb-3">
                  <DatePickerField
                    label={pick('Due Date (Optional)', 'Tarikh Tamat (Pilihan)')}
                    placeholder={pick('No date', 'Tiada tarikh')}
                    value={debtDueDate}
                    onChange={setDebtDueDate}
                    onClear={() => setDebtDueDate(null)}
                    clearLabel={pick('Clear', 'Kosongkan')}
                  />
                </View>
              ) : null}

              {/* 5. Notes (Optional) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Notes (Optional)', 'Nota (Pilihan)')}
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtNotes}
                onChangeText={setDebtNotes}
                placeholder={pick(
                  'e.g., Installment at month end / Account no.',
                  'cth., Ansuran hujung bulan / No. akaun'
                )}
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 6. Proof / Receipt (Optional) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Proof / Receipt (Optional)', 'Bukti / Resit (Pilihan)')}
              </Text>

              {debtReceiptUri ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-3.5 flex-row items-center justify-between gap-3">
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: debtReceiptUri,
                        title: personName || pick('Proof Preview', 'Pratonton Bukti'),
                        date: formatDisplayDate(debtDate),
                      })
                    }
                    className="flex-row items-center gap-3 flex-1 min-w-0"
                  >
                    {renderAttachmentThumbnail(debtReceiptUri, debtReceiptName)}
                    <View className="flex-1 min-w-0">
                      <Text
                        numberOfLines={1}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {debtReceiptName || pick('Proof attached', 'Bukti dilampirkan')}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                          {isPdfAttachment(debtReceiptUri, debtReceiptName)
                            ? pick('Tap to view PDF', 'Tekan untuk lihat PDF')
                            : pick('Tap to view full image', 'Tekan untuk lihat gambar penuh')}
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
                        {pick('Change', 'Tukar')}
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
                    {pick('Upload Image / PDF (Max 3 MB)', 'Muat Naik Gambar / PDF (Maks 3 MB)')}
                  </Text>
                </Pressable>
              )}

              {/* 7. Debt Update History */}
              {editingDebt ? (
                <View className="mb-5">
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center gap-1.5">
                      <History size={13} color={colors.icon} />
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                        {pick('Update History', 'Sejarah Kemas Kini')}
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
                        {pick('No debt update history yet.', 'Belum ada sejarah kemas kini hutang.')}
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

      {/* ================= EXPENSE CATEGORY FILTER MODAL ================= */}
      <FormModal
        visible={categoryFilterModalVisible}
        title={pick('Filter Category', 'Tapis Kategori')}
        onClose={() => setCategoryFilterModalVisible(false)}
        fullHeight={false}
      >
        <View className="gap-3">
          <Pressable
            onPress={() => {
              setSelectedCategoryFilter('All');
              setCategoryFilterModalVisible(false);
            }}
            className={`px-3.5 py-3 rounded-xl border flex-row items-center justify-between gap-3 ${
              selectedCategoryFilter === 'All'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              <Funnel
                size={15}
                color={
                  selectedCategoryFilter === 'All'
                    ? isDark
                      ? '#0A0A0B'
                      : '#FFFFFF'
                    : colors.iconStrong
                }
                strokeWidth={2}
              />
              <Text
                className={`text-[15px] font-semibold ${
                  selectedCategoryFilter === 'All'
                    ? 'text-white dark:text-[#0A0A0B]'
                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                }`}
              >
                {pick('All Categories', 'Semua Kategori')}
              </Text>
            </View>
            <View className="flex-row items-center gap-2 shrink-0">
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[13px] font-medium ${
                  selectedCategoryFilter === 'All'
                    ? 'text-zinc-300 dark:text-zinc-600'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {expensesInDateRange.length}
              </Text>
              {selectedCategoryFilter === 'All' ? (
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
              {pick(
                'No categories with records in this period.',
                'Tiada kategori dengan rekod dalam tempoh ini.'
              )}
            </Text>
          )}
        </View>
      </FormModal>

      <ConfirmDeleteModal
        visible={Boolean(pendingDelete)}
        title={pendingDelete?.title ?? pick('Confirm Delete', 'Sahkan Padam')}
        message={pendingDelete?.message ?? ''}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          pendingDelete?.onConfirm();
          setPendingDelete(null);
        }}
      />

      {/* ================= RECEIPT / SLIP IMAGE PREVIEW MODAL ================= */}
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
              isPdfAttachment(previewReceipt.uri, previewReceipt.title) ? (
                <View className="items-center">
                  {Platform.OS === 'web' ? (
                    <View className="w-full h-[380px] rounded-xl overflow-hidden border border-zinc-200 dark:border-[#242428] bg-zinc-100 dark:bg-[#101012] mb-3">
                      <iframe
                        src={previewReceipt.uri}
                        title={previewReceipt.title}
                        style={{ width: '100%', height: '100%', border: 'none' }}
                      />
                    </View>
                  ) : (
                    <View className="w-full py-10 px-4 rounded-xl border border-zinc-200 dark:border-[#242428] bg-zinc-50 dark:bg-[#101012] items-center justify-center mb-3">
                      <FileText size={40} color={colors.danger} />
                      <Text className="text-[15px] font-medium text-zinc-800 dark:text-zinc-200 mt-2.5 text-center">
                        {pick('PDF Document', 'Dokumen PDF')}
                      </Text>
                    </View>
                  )}
                  <Pressable
                    onPress={() => {
                      if (Platform.OS === 'web' && typeof window !== 'undefined') {
                        window.open(previewReceipt.uri, '_blank');
                      } else {
                        void Linking.openURL(previewReceipt.uri);
                      }
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center"
                  >
                    <Text className="text-[14px] font-semibold text-white dark:text-[#0A0A0B]">
                      {pick('Open PDF', 'Buka PDF')}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Image
                  source={{ uri: previewReceipt.uri }}
                  style={{ width: '100%', height: 380, borderRadius: 10 }}
                  resizeMode="contain"
                />
              )
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
