import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  Eye,
  FileImage,
  HandCoins,
  History,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import { DatePickerField } from '../components/DatePickerField';
import { DateRange, DateRangePickerField } from '../components/DateRangePickerField';
import { FinanceAnalyticsView } from '../components/FinanceAnalyticsView';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { useAppStore } from '../store/useAppStore';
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
  isSubscriptionActiveInRange,
  isSubscriptionExpired,
} from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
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
  const [activeSubTab, setActiveSubTab] = useState<ActiveExpenseSubTab>('komitmen');
  const [activeDebtTab, setActiveDebtTab] = useState<ActiveDebtSubTab>('memberi');
  const [debtStatusFilter, setDebtStatusFilter] = useState<DebtStatusFilter>('all');

  // Shared Date Range Filter & Category Filters
  const [selectedDateRange, setSelectedDateRange] = useState<DateRange | null>(null);
  const [selectedIncomeCategoryFilter, setSelectedIncomeCategoryFilter] =
    useState<string>('Semua');
  const [selectedCategoryFilter, setSelectedCategoryFilter] =
    useState<string>('Semua');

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

  // --- Hutang (Memberi Hutang & Berhutang) Modal State ---
  const [debtModalVisible, setDebtModalVisible] = useState(false);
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

  const editingDebt = useMemo(
    () => (editingDebtId ? debts.find((d) => d.id === editingDebtId) ?? null : null),
    [editingDebtId, debts]
  );

  // --- Inline Debt History Editor State ---
  const [editingHistoryId, setEditingHistoryId] = useState<string | null>(null);
  const [editHistField, setEditHistField] = useState<'amount' | 'payment'>('amount');
  const [editHistDirection, setEditHistDirection] = useState<'add' | 'sub'>('add');
  const [editHistPrevText, setEditHistPrevText] = useState('');
  const [editHistNewText, setEditHistNewText] = useState('');
  const [editHistDeltaText, setEditHistDeltaText] = useState('');
  const [editHistNote, setEditHistNote] = useState('');

  // --- Receipt Fullscreen Viewer State ---
  const [previewReceipt, setPreviewReceipt] = useState<{
    uri: string;
    title: string;
    date: string;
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

  const usedCategories = useMemo(() => {
    const set = new Set<string>(['Semua']);
    for (const e of expenses) {
      if (e.category) set.add(e.category);
    }
    return Array.from(set);
  }, [expenses]);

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
    setIncModalVisible(true);
  };

  const openEditIncModal = (inc: Income) => {
    setEditingIncId(inc.id);
    setSourceName(inc.sourceName);
    setIncAmountText(String(inc.amount));
    if (INCOME_CATEGORIES.includes(inc.category)) {
      setIncCategory(inc.category);
      setCustomIncCategory('');
    } else {
      setIncCategory('Lain-lain');
      setCustomIncCategory(inc.category);
    }
    setIncomeDate(inc.incomeDate);
    setIncNotes(inc.notes ?? '');
    setIncReceiptUri(inc.receiptUri);
    setIncReceiptName(inc.receiptName);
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

    setEditingSubId(sub.id);
    setServiceName(sub.serviceName);
    setAmountText(String(sub.amount));
    setBillingCycle(sub.billingCycle);
    setSubStartDate(earliestSiblingStart);
    setSubEndDate(sub.endDate ?? null);
    setPaymentMethod(sub.paymentMethod ?? '');
    setStatus(sub.status);
    setSubEditMode('forward');
    setSubEffectiveDate(getLocalDateString());
    setConfirmEditAllVisible(false);
    setSubModalVisible(true);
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
    setExpModalVisible(true);
  };

  const openEditExpModal = (exp: Expense) => {
    setEditingExpId(exp.id);
    setItemName(exp.itemName);
    setExpAmountText(String(exp.amount));
    if (EXPENSE_CATEGORIES.includes(exp.category)) {
      setExpCategory(exp.category);
      setCustomCategory('');
    } else {
      setExpCategory('Lain-lain');
      setCustomCategory(exp.category);
    }
    setExpenseDate(exp.expenseDate);
    setReceiptUri(exp.receiptUri);
    setReceiptName(exp.receiptName);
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
    setEditingDebtId(null);
    setDebtType(activeDebtTab === 'memberi' ? 'given' : 'taken');
    setPersonName('');
    setDebtTitle('');
    setDebtAmountText('');
    setDebtPaidAmountText('');
    setDebtDate(defaultDate);
    setDebtDueDate(null);
    setDebtNotes('');
    setDebtReceiptUri(null);
    setDebtReceiptName(null);
    setEditingHistoryId(null);
    setDebtModalVisible(true);
  };

  const openEditDebtModal = (debt: Debt) => {
    setEditingDebtId(debt.id);
    setDebtType(debt.debtType);
    setPersonName(debt.personName);
    setDebtTitle(debt.title ?? '');
    setDebtAmountText(String(debt.amount));
    setDebtPaidAmountText(debt.paidAmount > 0 ? String(debt.paidAmount) : '');
    setDebtDate(debt.debtDate);
    setDebtDueDate(debt.dueDate ?? null);
    setDebtNotes(debt.notes ?? '');
    setDebtReceiptUri(debt.receiptUri);
    setDebtReceiptName(debt.receiptName);
    setEditingHistoryId(null);
    setDebtModalVisible(true);
  };

  const startEditHistoryEntry = (entry: DebtHistoryEntry) => {
    setEditingHistoryId(entry.id);
    setEditHistField(entry.field);
    setEditHistDirection(entry.delta >= 0 ? 'add' : 'sub');
    setEditHistPrevText(String(entry.previousValue));
    setEditHistNewText(String(entry.newValue));
    setEditHistDeltaText(String(Math.abs(entry.delta)));
    setEditHistNote(entry.note ?? '');
  };

  const handleChangeHistDelta = (text: string, directionOverride?: 'add' | 'sub') => {
    setEditHistDeltaText(text);
    const dir = directionOverride ?? editHistDirection;
    const prevVal = Number.parseFloat(editHistPrevText);
    const absDelta = Number.parseFloat(text);
    if (!Number.isNaN(prevVal) && !Number.isNaN(absDelta) && absDelta >= 0) {
      const nextNew = Math.max(
        0,
        Number((dir === 'add' ? prevVal + absDelta : prevVal - absDelta).toFixed(2))
      );
      setEditHistNewText(String(nextNew));
    }
  };

  const handleChangeHistPrev = (text: string) => {
    setEditHistPrevText(text);
    const prevVal = Number.parseFloat(text);
    const newVal = Number.parseFloat(editHistNewText);
    if (!Number.isNaN(prevVal) && !Number.isNaN(newVal)) {
      const diff = Number((newVal - prevVal).toFixed(2));
      setEditHistDirection(diff >= 0 ? 'add' : 'sub');
      setEditHistDeltaText(String(Math.abs(diff)));
    }
  };

  const handleChangeHistNew = (text: string) => {
    setEditHistNewText(text);
    const prevVal = Number.parseFloat(editHistPrevText);
    const newVal = Number.parseFloat(text);
    if (!Number.isNaN(prevVal) && !Number.isNaN(newVal)) {
      const diff = Number((newVal - prevVal).toFixed(2));
      setEditHistDirection(diff >= 0 ? 'add' : 'sub');
      setEditHistDeltaText(String(Math.abs(diff)));
    }
  };

  const handleSaveHistoryEntry = (entry: DebtHistoryEntry) => {
    if (!editingDebt) return;
    const prevVal = Number.parseFloat(editHistPrevText);
    const newVal = Number.parseFloat(editHistNewText);
    const absDelta = Number.parseFloat(editHistDeltaText);

    const safePrev = Number.isNaN(prevVal) || prevVal < 0 ? entry.previousValue : Number(prevVal.toFixed(2));
    let safeDelta: number;
    let safeNew: number;

    if (!Number.isNaN(absDelta) && absDelta >= 0) {
      safeDelta = Number((editHistDirection === 'add' ? absDelta : -absDelta).toFixed(2));
      safeNew =
        !Number.isNaN(newVal) && newVal >= 0
          ? Number(newVal.toFixed(2))
          : Math.max(0, Number((safePrev + safeDelta).toFixed(2)));
    } else if (!Number.isNaN(newVal) && newVal >= 0) {
      safeNew = Number(newVal.toFixed(2));
      safeDelta = Number((safeNew - safePrev).toFixed(2));
    } else {
      return;
    }

    const nextHistory = (editingDebt.history ?? []).map((item) =>
      item.id === entry.id
        ? {
            ...item,
            field: editHistField,
            previousValue: safePrev,
            newValue: safeNew,
            delta: safeDelta,
            note: editHistNote.trim() || null,
          }
        : item
    );

    updateDebtHistory(editingDebt.id, nextHistory);
    setEditingHistoryId(null);
  };

  const handleDeleteHistoryEntry = (entryId: string) => {
    if (!editingDebt) return;
    const nextHistory = (editingDebt.history ?? []).filter((item) => item.id !== entryId);
    updateDebtHistory(editingDebt.id, nextHistory);
    if (editingHistoryId === entryId) {
      setEditingHistoryId(null);
    }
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
      receiptUri: debtReceiptUri,
      receiptName: debtReceiptName,
    };

    if (editingDebtId) {
      updateDebt(editingDebtId, payload);
    } else {
      addDebt(payload);
    }

    setActiveDebtTab(debtType === 'given' ? 'memberi' : 'berhutang');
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

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pt-3.5 pb-28 gap-3.5 max-w-2xl w-full self-center"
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
              className={`text-[11.5px] font-semibold ${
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
              className={`text-[11.5px] font-semibold ${
                activeSection === 'perbelanjaan'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Perbelanjaan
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
              className={`text-[11.5px] font-semibold ${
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
                className="text-[9.5px] font-mono text-zinc-400 dark:text-zinc-500"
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
              className={`text-[11.5px] font-semibold ${
                activeSection === 'analitik'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Analitik
            </Text>
          </Pressable>
        </View>

        {/* 2. Date Range Selector / Filter Bar (dd/mm/yyyy) — above Jumlah Pengeluaran on Perbelanjaan & top of Pendapatan */}
        {activeSection === 'pendapatan' || activeSection === 'perbelanjaan' ? (
          <View>
            <DateRangePickerField
              compact
              value={selectedDateRange}
              placeholder="Pilih Tarikh"
              onChange={(range) => setSelectedDateRange(range)}
              onClear={() => setSelectedDateRange(null)}
            />
          </View>
        ) : null}

        {/* 2A. Combined Total Card (Jumlah Pengeluaran) & Sub-Tabs under Perbelanjaan */}
        {activeSection === 'perbelanjaan' ? (
          <>
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] px-4 py-3">
              <View className="flex-row items-baseline justify-between gap-2">
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Jumlah Pengeluaran
                </Text>
                {selectedDateRange ? (
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[10.5px] font-mono text-zinc-400 dark:text-zinc-500"
                  >
                    {formatDateRangeLabel(selectedDateRange)}
                  </Text>
                ) : null}
              </View>

              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[19px] font-semibold font-mono text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
              >
                {formatCurrency(monthlyTotal + expenseMetrics.filteredTotal)}
              </Text>
            </View>

            <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428]">
              <Pressable
                onPress={() => setActiveSubTab('komitmen')}
                className={`flex-1 py-1.5 px-3 rounded-lg items-center justify-center flex-row gap-1.5 ${
                  activeSubTab === 'komitmen'
                    ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                    : ''
                }`}
              >
                <Text
                  className={`text-[11.5px] font-semibold ${
                    activeSubTab === 'komitmen'
                      ? 'text-zinc-900 dark:text-[#F4F4F5]'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Senarai Komitmen
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500"
                >
                  {activeCurrentSubscriptions.length}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setActiveSubTab('perbelanjaan')}
                className={`flex-1 py-1.5 px-3 rounded-lg items-center justify-center flex-row gap-1.5 ${
                  activeSubTab === 'perbelanjaan'
                    ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                    : ''
                }`}
              >
                <Text
                  className={`text-[11.5px] font-semibold ${
                    activeSubTab === 'perbelanjaan'
                      ? 'text-zinc-900 dark:text-[#F4F4F5]'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Senarai Perbelanjaan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500"
                >
                  {expenses.length}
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
                className={`text-[11.5px] font-semibold ${
                  activeDebtTab === 'memberi'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Memberi Hutang
              </Text>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500"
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
                className={`text-[11.5px] font-semibold ${
                  activeDebtTab === 'berhutang'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Berhutang
              </Text>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500"
              >
                {unsettledTakenCount}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* 3. Date Range Selector / Filter Bar on Hutang */}
        {activeSection === 'hutang' ? (
          <View>
            <DateRangePickerField
              compact
              value={selectedDateRange}
              placeholder="Pilih Tarikh"
              onChange={(range) => setSelectedDateRange(range)}
              onClear={() => setSelectedDateRange(null)}
            />
          </View>
        ) : null}

        {/* ================= SECTION 1: PENDAPATAN ================= */}
        {activeSection === 'pendapatan' ? (
          <>
            {/* Dual-Metric Income Summary */}
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row overflow-hidden">
              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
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
                  className="text-[17px] font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-1"
                >
                  {formatCurrency(incomeMetrics.filteredTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Pendapatan Bulan Ini
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[17px] font-semibold font-mono text-zinc-900 dark:text-[#F4F4F5] mt-1"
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
                        className={`text-[11.5px] font-medium ${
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
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? `Pendapatan (${formatDateRangeLabel(selectedDateRange)})`
                    : 'Senarai Pendapatan'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
                >
                  {filteredIncomes.length}
                </Text>
              </View>

              {filteredIncomes.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <View className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 items-center justify-center mb-2.5">
                    <ArrowDownLeft size={18} color={colors.success} />
                  </View>
                  <Text className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
                    {selectedDateRange
                      ? `Tiada pendapatan pada ${formatDateRangeLabel(selectedDateRange)}`
                      : 'Belum ada pendapatan direkodkan'}
                  </Text>
                  <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tekan butang + untuk rekod gaji, komisen, freelance, bonus atau aliran tunai masuk.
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
                              className="text-xs font-mono font-semibold text-zinc-700 dark:text-zinc-300"
                            >
                              {formatDisplayDate(group.dateIso)}
                            </Text>
                            {isToday ? (
                              <View className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-[#1C1C1F]">
                                <Text className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
                                  Hari Ini
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400"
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
                                  className="text-[13.5px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                                >
                                  {inc.sourceName}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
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
                                    <Text className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                      Slip
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>

                              {inc.notes ? (
                                <Text
                                  numberOfLines={1}
                                  className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                                >
                                  {inc.notes}
                                </Text>
                              ) : null}
                            </View>

                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13px] font-mono font-medium text-emerald-600 dark:text-emerald-400 shrink-0"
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
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {activeDebtTab === 'memberi'
                    ? 'Baki Belum Dikutip'
                    : 'Baki Perlu Dibayar'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[17px] font-semibold font-mono mt-1 ${
                    activeDebtTab === 'memberi'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : debtMetrics.remainingTotal > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {formatCurrency(debtMetrics.remainingTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {activeDebtTab === 'memberi'
                    ? 'Jumlah Memberi Hutang'
                    : 'Jumlah Berhutang'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[17px] font-semibold font-mono text-zinc-600 dark:text-zinc-300 mt-1"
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
                        className={`text-[11.5px] font-medium ${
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
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {activeDebtTab === 'memberi'
                    ? 'Senarai Memberi Hutang'
                    : 'Senarai Berhutang'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
                >
                  {filteredDebts.length}
                </Text>
              </View>

              {filteredDebts.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <View className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center mb-2.5">
                    {activeDebtTab === 'memberi' ? (
                      <ArrowUpRight size={18} color={colors.success} />
                    ) : (
                      <HandCoins size={18} color={colors.iconStrong} />
                    )}
                  </View>
                  <Text className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
                    {activeDebtTab === 'memberi'
                      ? 'Tiada rekod memberi hutang'
                      : 'Tiada rekod berhutang'}
                  </Text>
                  <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {activeDebtTab === 'memberi'
                      ? 'Tekan butang + untuk rekod individu yang meminjam daripada anda serta baki bayaran balik.'
                      : 'Tekan butang + untuk rekod pinjaman atau hutang yang perlu anda jelaskan.'}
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
                                className={`text-[13.5px] font-medium ${
                                  debt.isSettled
                                    ? 'line-through text-zinc-400 dark:text-zinc-500'
                                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                                }`}
                              >
                                {debt.personName}
                              </Text>

                              {debt.title ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text
                                    numberOfLines={1}
                                    className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400"
                                  >
                                    {debt.title}
                                  </Text>
                                </View>
                              ) : null}

                              {debt.isSettled ? (
                                <View className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25">
                                  <Text className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Selesai
                                  </Text>
                                </View>
                              ) : null}

                              {debt.receiptUri ? (
                                <Pressable
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    setPreviewReceipt({
                                      uri: debt.receiptUri!,
                                      title: `${debt.personName}${debt.title ? ` · ${debt.title}` : ''}`,
                                      date: formatDisplayDate(debt.debtDate),
                                    });
                                  }}
                                  hitSlop={6}
                                  className="flex-row items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25"
                                >
                                  <Receipt size={10} color={colors.success} />
                                  <Text className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Bukti
                                  </Text>
                                </Pressable>
                              ) : null}
                            </View>

                            <Text
                              numberOfLines={1}
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[11px] font-mono text-zinc-500 dark:text-zinc-500 mt-0.5"
                            >
                              {formatDisplayDate(debt.debtDate)}
                              {debt.history && debt.history.length > 0
                                ? ` · ${debt.history.length} kemaskini`
                                : ''}
                              {debt.notes ? ` · ${debt.notes}` : ''}
                            </Text>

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
                                  className={`text-[10.5px] font-mono ${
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
                                  className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 mt-0.5"
                                >
                                  Dibayar {formatCurrency(debt.paidAmount)} / {formatCurrency(debt.amount)}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <View className="items-end shrink-0">
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className={`text-[13px] font-mono font-medium ${
                                debt.isSettled
                                  ? 'text-zinc-500 dark:text-zinc-400'
                                  : activeDebtTab === 'memberi'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-zinc-900 dark:text-[#F4F4F5]'
                              }`}
                            >
                              {formatCurrency(debt.isSettled ? debt.amount : remaining, debt.currency)}
                            </Text>
                            {hasPartial ? (
                              <Text className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-0.5">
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
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Komitmen Bulanan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[17px] font-semibold font-mono text-zinc-900 dark:text-[#F4F4F5] mt-1"
                >
                  {formatCurrency(monthlyTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Anggaran Tahunan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[17px] font-semibold font-mono text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(yearlyTotal)}
                </Text>
              </View>
            </View>

            {/* Senarai Komitmen List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? `Komitmen (${formatDateRangeLabel(selectedDateRange)})`
                    : 'Senarai Komitmen'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
                >
                  {filteredSubscriptions.length}
                </Text>
              </View>

              {filteredSubscriptions.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
                    {selectedDateRange
                      ? `Tiada bil komitmen pada ${formatDateRangeLabel(selectedDateRange)}`
                      : 'Tiada komitmen direkodkan'}
                  </Text>
                  <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {selectedDateRange
                      ? 'Tekan Semua Tarikh untuk melihat keseluruhan senarai komitmen, atau tekan + untuk tambah komitmen.'
                      : 'Tambah rumah, internet, insurans, Netflix atau komitmen tetap supaya tidak terlepas tarikh bil.'}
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

                    const dotClass =
                      isInactive || isExpired
                        ? 'bg-zinc-400 dark:bg-zinc-600'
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
                                className="text-[13.5px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {sub.serviceName}
                              </Text>

                              {isInactive ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                  <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {sub.status === 'paused' ? 'Dijeda' : 'Batal'}
                                  </Text>
                                </View>
                              ) : isExpired ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                  <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                    Tamat
                                  </Text>
                                </View>
                              ) : days === 0 ? (
                                <View className="px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20">
                                  <Text className="text-[10px] font-medium text-red-600 dark:text-red-400">
                                    Hari ini
                                  </Text>
                                </View>
                              ) : days !== null && days > 0 && days <= 3 ? (
                                <View className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20">
                                  <Text className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                    {days} hari lagi
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            <Text
                              numberOfLines={1}
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[11.5px] font-mono text-zinc-500 dark:text-zinc-500 mt-0.5"
                            >
                              {periodLabel}
                              {sub.paymentMethod ? ` · ${sub.paymentMethod}` : ''}
                            </Text>
                          </View>
                        </View>

                        <View className="items-end shrink-0">
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[13px] font-mono font-medium text-zinc-900 dark:text-[#F4F4F5]"
                          >
                            {formatCurrency(sub.amount, sub.currency)}
                          </Text>
                          <Text className="text-[10.5px] text-zinc-400 dark:text-zinc-500 mt-0.5">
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
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Rekod Bil Lama / Tamat
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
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
                                className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300"
                              >
                                {sub.serviceName}
                              </Text>
                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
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
                              className="text-[11px] font-mono text-zinc-500 dark:text-zinc-500 mt-0.5"
                            >
                              {periodLabel}
                              {sub.paymentMethod ? ` · ${sub.paymentMethod}` : ''}
                            </Text>
                          </View>
                        </View>

                        <View className="items-end shrink-0">
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[12.5px] font-mono font-medium text-zinc-600 dark:text-zinc-400"
                          >
                            {formatCurrency(sub.amount, sub.currency)}
                          </Text>
                          <Text className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-0.5">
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
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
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
                  className="text-[17px] font-semibold font-mono text-zinc-900 dark:text-[#F4F4F5] mt-1"
                >
                  {formatCurrency(expenseMetrics.filteredTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Perbelanjaan Bulan Ini
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[17px] font-semibold font-mono text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(expenseMetrics.monthTotal)}
                </Text>
              </View>
            </View>

            {/* Category Quick Filter Pills */}
            {expenses.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-1.5 py-0.5"
              >
                {usedCategories.map((cat) => {
                  const active = selectedCategoryFilter === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setSelectedCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg border ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[11.5px] font-medium ${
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

            {/* Senarai Perbelanjaan List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? `Perbelanjaan (${formatDateRangeLabel(selectedDateRange)})`
                    : 'Senarai Perbelanjaan'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
                >
                  {filteredExpenses.length}
                </Text>
              </View>

              {filteredExpenses.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <View className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center mb-2.5">
                    <Receipt size={18} color={colors.iconStrong} />
                  </View>
                  <Text className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
                    {selectedDateRange
                      ? `Tiada perbelanjaan pada ${formatDateRangeLabel(selectedDateRange)}`
                      : 'Belum ada perbelanjaan direkodkan'}
                  </Text>
                  <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tekan butang + untuk masukkan item, harga, kategori, tarikh, dan lampiran resit.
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
                              className="text-xs font-mono font-semibold text-zinc-700 dark:text-zinc-300"
                            >
                              {formatDisplayDate(group.dateIso)}
                            </Text>
                            {isToday ? (
                              <View className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-[#1C1C1F]">
                                <Text className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
                                  Hari Ini
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-xs font-mono font-semibold text-zinc-600 dark:text-zinc-300"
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
                                  className="text-[13.5px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                                >
                                  {exp.itemName}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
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
                                    <Text className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                      Resit
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>
                            </View>

                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13px] font-mono font-medium text-zinc-900 dark:text-[#F4F4F5] shrink-0"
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
          className="absolute bottom-[72px] right-4 w-11 h-11 rounded-xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center shadow-lg"
        >
          <Plus size={20} color={fabIconColor} />
        </Pressable>
      ) : null}

      {/* ================= MODAL 0: TAMBAH / SUNTING PENDAPATAN ================= */}
      <Modal
        visible={incModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIncModalVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/50">
          <View className="bg-white dark:bg-[#141416] border-t border-zinc-200 dark:border-[#242428] rounded-t-2xl max-h-[90%]">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="p-5 pb-8"
            >
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-base font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  {editingIncId ? 'Kemas Kini Pendapatan' : 'Rekod Pendapatan Baru'}
                </Text>
                <Pressable onPress={() => setIncModalVisible(false)} className="p-1">
                  <X size={18} color={colors.icon} />
                </Pressable>
              </View>

              {/* 1. Sumber Pendapatan */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Sumber Pendapatan
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={sourceName}
                onChangeText={setSourceName}
                placeholder="Cth: Gaji Bulanan, Projek Web, Dividen ASB"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 2. Jumlah & Tarikh (dd/mm/yyyy) */}
              <View className="flex-row gap-3 mb-3">
                <View className="flex-1">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Jumlah (RM)
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={incAmountText}
                    onChangeText={setIncAmountText}
                    keyboardType="decimal-pad"
                    placeholder="3500.00"
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] font-mono text-zinc-900 dark:text-[#F4F4F5]"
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
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                        className={`text-xs font-medium ${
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
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2 text-[13px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                />
              ) : null}

              {/* 4. Catatan (Pilihan) */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Catatan (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={incNotes}
                onChangeText={setIncNotes}
                placeholder="Cth: Masuk akaun Maybank / klien ABC"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 5. Slip / Bukti Resit (Pilihan) */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                        className="text-xs font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {incReceiptName || 'Slip dilampirkan'}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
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
                      <Text className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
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
                  <Text className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Muat Naik Slip / Gambar Bukti
                  </Text>
                </Pressable>
              )}

              <View className="gap-2">
                <Pressable
                  onPress={handleSaveInc}
                  className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
                >
                  <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                    {editingIncId ? 'Kemaskini Pendapatan' : 'Simpan Pendapatan'}
                  </Text>
                </Pressable>

                {editingIncId ? (
                  <Pressable
                    onPress={() => {
                      deleteIncome(editingIncId);
                      setEditingIncId(null);
                      setIncModalVisible(false);
                    }}
                    className="bg-red-500/10 border border-red-500/20 rounded-lg py-2.5 flex-row items-center justify-center gap-1.5"
                  >
                    <Trash2 size={14} color={colors.danger} />
                    <Text className="text-red-600 dark:text-red-400 font-medium text-[13px]">
                      Padam Pendapatan
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 1: TAMBAH / SUNTING KOMITMEN ================= */}
      <Modal
        visible={subModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSubModalVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/50">
          <View className="bg-white dark:bg-[#141416] border-t border-zinc-200 dark:border-[#242428] rounded-t-2xl max-h-[88%]">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="p-5 pb-8"
            >
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-base font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  {editingSubId ? 'Kemas Kini Komitmen' : 'Komitmen Baru'}
                </Text>
                <Pressable onPress={() => setSubModalVisible(false)} className="p-1">
                  <X size={18} color={colors.icon} />
                </Pressable>
              </View>

              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Nama Komitmen
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={serviceName}
                onChangeText={setServiceName}
                placeholder="Cth: Sewa Rumah, Unifi, Insurans, Netflix"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Harga (RM)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                placeholder="55.00"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] font-mono text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                        className={`text-xs font-medium ${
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
                  <Text className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                    Biarkan kosong jika komitmen ini sentiasa ada setiap kitaran.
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
                  <Text className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                    Rekod bil sebelum {formatDisplayDate(subEffectiveDate)} kekal seperti asal.
                  </Text>
                </View>
              )}

              {editingSubId ? (
                <View className="mb-3.5">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                            className={`text-xs font-medium ${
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

              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kaedah Pembayaran (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={paymentMethod}
                onChangeText={setPaymentMethod}
                placeholder="Cth: Maybank Debit / ShopeePay"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-4"
              />

              {/* Pilihan Mod Kemaskini apabila menyunting Komitmen */}
              {editingSubId ? (
                <View className="mb-5">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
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
                        <Text className="text-[12.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          Kemaskini ke hadapan sahaja
                        </Text>
                        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-4">
                          Bil lama kekal seperti asal. Kemaskini baru ini hanya terpakai untuk bil ke hadapan.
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
                        <Text className="text-[12.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          Edit semua sekali terus
                        </Text>
                        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-4">
                          Tukar keseluruhan rekod komitmen ini termasuk bil lama pada bulan-bulan lepas.
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <View className="gap-2">
                <Pressable
                  onPress={handleSaveSub}
                  className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
                >
                  <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                    {editingSubId
                      ? subEditMode === 'forward'
                        ? 'Kemaskini Ke Hadapan'
                        : 'Edit Semua Sekali'
                      : 'Simpan Komitmen'}
                  </Text>
                </Pressable>

                {editingSubId ? (
                  <Pressable
                    onPress={() => {
                      deleteSubscription(editingSubId);
                      setEditingSubId(null);
                      setSubModalVisible(false);
                    }}
                    className="bg-red-500/10 border border-red-500/20 rounded-lg py-2.5 flex-row items-center justify-center gap-1.5"
                  >
                    <Trash2 size={14} color={colors.danger} />
                    <Text className="text-red-600 dark:text-red-400 font-medium text-[13px]">
                      Padam Komitmen
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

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

            <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
              Sahkan Edit Semua Sekali?
            </Text>
            <Text className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-5">
              Tindakan ini akan mengubah keseluruhan rekod komitmen{' '}
              <Text className="font-semibold text-zinc-800 dark:text-zinc-200">
                {serviceName.trim() || 'ini'}
              </Text>{' '}
              termasuk kiraan bil lama pada bulan-bulan lepas. Adakah anda pasti?
            </Text>

            <View className="flex-row gap-2.5 mt-5">
              <Pressable
                onPress={() => setConfirmEditAllVisible(false)}
                className="flex-1 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] items-center"
              >
                <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Batal
                </Text>
              </Pressable>

              <Pressable
                onPress={executeEditAllSub}
                className="flex-1 py-2.5 rounded-lg bg-amber-500 items-center"
              >
                <Text className="text-xs font-semibold text-[#0A0A0B]">
                  Ya, Edit Semua
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ================= MODAL 2: TAMBAH / SUNTING PERBELANJAAN ================= */}
      <Modal
        visible={expModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setExpModalVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/50">
          <View className="bg-white dark:bg-[#141416] border-t border-zinc-200 dark:border-[#242428] rounded-t-2xl max-h-[90%]">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="p-5 pb-8"
            >
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-base font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  {editingExpId ? 'Kemas Kini Perbelanjaan' : 'Rekod Perbelanjaan Baru'}
                </Text>
                <Pressable onPress={() => setExpModalVisible(false)} className="p-1">
                  <X size={18} color={colors.icon} />
                </Pressable>
              </View>

              {/* 1. Item Apa */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Item Perbelanjaan
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={itemName}
                onChangeText={setItemName}
                placeholder="Cth: Makan Tengah Hari, Minyak RON95, Barang Dapur"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 2. Harga & 3. Tarikh (dd/mm/yyyy) */}
              <View className="flex-row gap-3 mb-3">
                <View className="flex-1">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Harga (RM)
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={expAmountText}
                    onChangeText={setExpAmountText}
                    keyboardType="decimal-pad"
                    placeholder="15.50"
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] font-mono text-zinc-900 dark:text-[#F4F4F5]"
                  />
                </View>

                <View className="flex-1">
                  <DatePickerField
                    label="Tarikh"
                    value={expenseDate}
                    onChange={setExpenseDate}
                  />
                </View>
              </View>

              {/* 4. Kategori */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kategori
              </Text>
              <View className="flex-row gap-1.5 mb-3 flex-wrap">
                {EXPENSE_CATEGORIES.map((cat) => {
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
                        className={`text-xs font-medium ${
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
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2 text-[13px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                />
              ) : null}

              {/* 5. Lampiran Resit */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                        className="text-xs font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {receiptName || 'Resit dilampirkan'}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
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
                      <Text className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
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
                  <Text className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Muat Naik Gambar Resit
                  </Text>
                </Pressable>
              )}

              <View className="gap-2">
                <Pressable
                  onPress={handleSaveExp}
                  className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
                >
                  <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                    {editingExpId ? 'Kemaskini Perbelanjaan' : 'Simpan Perbelanjaan'}
                  </Text>
                </Pressable>

                {editingExpId ? (
                  <Pressable
                    onPress={() => {
                      deleteExpense(editingExpId);
                      setEditingExpId(null);
                      setExpModalVisible(false);
                    }}
                    className="bg-red-500/10 border border-red-500/20 rounded-lg py-2.5 flex-row items-center justify-center gap-1.5"
                  >
                    <Trash2 size={14} color={colors.danger} />
                    <Text className="text-red-600 dark:text-red-400 font-medium text-[13px]">
                      Padam Perbelanjaan
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 3: TAMBAH / SUNTING HUTANG ================= */}
      <Modal
        visible={debtModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setDebtModalVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/50">
          <View className="bg-white dark:bg-[#141416] border-t border-zinc-200 dark:border-[#242428] rounded-t-2xl max-h-[90%]">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="p-5 pb-8"
            >
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-base font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  {editingDebtId
                    ? debtType === 'given'
                      ? 'Kemas Kini Memberi Hutang'
                      : 'Kemas Kini Berhutang'
                    : debtType === 'given'
                    ? 'Rekod Memberi Hutang'
                    : 'Rekod Berhutang'}
                </Text>
                <Pressable onPress={() => setDebtModalVisible(false)} className="p-1">
                  <X size={18} color={colors.icon} />
                </Pressable>
              </View>

              {/* 1. Tarikh */}
              <View className="mb-3">
                <DatePickerField
                  label="Tarikh"
                  value={debtDate}
                  onChange={setDebtDate}
                />
              </View>

              {/* 2. Nama Individu / Pihak */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 3. Tujuan */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Tujuan (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtTitle}
                onChangeText={setDebtTitle}
                placeholder="Cth: Pinjam kecemasan, Kongsi bil makan, Modal"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 4. Jumlah Hutang (RM) */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Jumlah Hutang (RM)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtAmountText}
                onChangeText={setDebtAmountText}
                keyboardType="decimal-pad"
                placeholder="100.00"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] font-mono text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 5. Sudah Dibayar (RM) */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Sudah Dibayar (RM)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtPaidAmountText}
                onChangeText={setDebtPaidAmountText}
                keyboardType="decimal-pad"
                placeholder="0.00"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] font-mono text-zinc-900 dark:text-[#F4F4F5] mb-2"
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
                      className={`text-[11.5px] font-medium ${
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
                      className={`text-xs font-mono font-semibold ${
                        autoSettled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-zinc-900 dark:text-[#F4F4F5]'
                      }`}
                    >
                      {autoSettled ? 'RM 0.00' : formatCurrency(remainingVal)}
                    </Text>
                  </View>
                );
              })()}

              {/* 6. Tarikh Jangka Bayar (Pilihan) */}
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

              {/* 5. Catatan (Pilihan) */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Catatan (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtNotes}
                onChangeText={setDebtNotes}
                placeholder="Cth: Bayar ansuran hujung bulan / No. akaun"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 6. Bukti / Resit (Pilihan) */}
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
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
                        className="text-xs font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {debtReceiptName || 'Bukti dilampirkan'}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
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
                      <Text className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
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
                  <Text className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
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
                      <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        Sejarah Kemaskini
                      </Text>
                    </View>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
                    >
                      {editingDebt.history?.length ?? 0}
                    </Text>
                  </View>

                  {!editingDebt.history || editingDebt.history.length === 0 ? (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] rounded-xl px-3.5 py-3">
                      <Text className="text-xs text-zinc-400 dark:text-zinc-500">
                        Belum ada sejarah penambahan atau pengurangan hutang.
                      </Text>
                    </View>
                  ) : (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] rounded-xl overflow-hidden">
                      {editingDebt.history.map((entry, idx) => {
                        const isEditingThis = editingHistoryId === entry.id;
                        const isIncrease = entry.delta > 0;
                        const label =
                          entry.field === 'amount'
                            ? isIncrease
                              ? 'Tambah Hutang'
                              : 'Kurang Hutang'
                            : isIncrease
                            ? 'Tambah Bayaran'
                            : 'Kurang Bayaran';
                        const isPositiveEffect =
                          (entry.field === 'payment' && isIncrease) ||
                          (entry.field === 'amount' && !isIncrease);
                        const deltaText = `${isIncrease ? '+' : '-'}${formatCurrency(
                          Math.abs(entry.delta),
                          editingDebt.currency
                        )}`;

                        if (isEditingThis) {
                          return (
                            <View
                              key={entry.id}
                              className={`p-3 bg-white dark:bg-[#141416] ${
                                idx > 0
                                  ? 'border-t border-black/5 dark:border-white/5'
                                  : ''
                              }`}
                            >
                              {/* Jenis: Jumlah Hutang | Bayaran */}
                              <View className="flex-row gap-1.5 mb-2">
                                <Pressable
                                  onPress={() => setEditHistField('amount')}
                                  className={`flex-1 py-1.5 rounded-lg border items-center ${
                                    editHistField === 'amount'
                                      ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                                      : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                                  }`}
                                >
                                  <Text
                                    className={`text-[11px] font-semibold ${
                                      editHistField === 'amount'
                                        ? 'text-white dark:text-[#0A0A0B]'
                                        : 'text-zinc-600 dark:text-zinc-400'
                                    }`}
                                  >
                                    Jumlah Hutang
                                  </Text>
                                </Pressable>

                                <Pressable
                                  onPress={() => setEditHistField('payment')}
                                  className={`flex-1 py-1.5 rounded-lg border items-center ${
                                    editHistField === 'payment'
                                      ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                                      : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                                  }`}
                                >
                                  <Text
                                    className={`text-[11px] font-semibold ${
                                      editHistField === 'payment'
                                        ? 'text-white dark:text-[#0A0A0B]'
                                        : 'text-zinc-600 dark:text-zinc-400'
                                    }`}
                                  >
                                    Bayaran
                                  </Text>
                                </Pressable>
                              </View>

                              {/* Tindakan: + Tambah | - Kurang */}
                              <View className="flex-row gap-1.5 mb-2.5">
                                <Pressable
                                  onPress={() => {
                                    setEditHistDirection('add');
                                    handleChangeHistDelta(editHistDeltaText, 'add');
                                  }}
                                  className={`flex-1 py-1.5 rounded-lg border items-center ${
                                    editHistDirection === 'add'
                                      ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                                      : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                                  }`}
                                >
                                  <Text
                                    className={`text-[11px] font-semibold ${
                                      editHistDirection === 'add'
                                        ? 'text-white dark:text-[#0A0A0B]'
                                        : 'text-zinc-600 dark:text-zinc-400'
                                    }`}
                                  >
                                    + Tambah
                                  </Text>
                                </Pressable>

                                <Pressable
                                  onPress={() => {
                                    setEditHistDirection('sub');
                                    handleChangeHistDelta(editHistDeltaText, 'sub');
                                  }}
                                  className={`flex-1 py-1.5 rounded-lg border items-center ${
                                    editHistDirection === 'sub'
                                      ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                                      : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                                  }`}
                                >
                                  <Text
                                    className={`text-[11px] font-semibold ${
                                      editHistDirection === 'sub'
                                        ? 'text-white dark:text-[#0A0A0B]'
                                        : 'text-zinc-600 dark:text-zinc-400'
                                    }`}
                                  >
                                    - Kurang
                                  </Text>
                                </Pressable>
                              </View>

                              {/* Jumlah Perubahan (RM) */}
                              <Text className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                                Jumlah Perubahan (RM)
                              </Text>
                              <TextInput
                                placeholderTextColor={colors.placeholder}
                                value={editHistDeltaText}
                                onChangeText={(t) => handleChangeHistDelta(t)}
                                keyboardType="decimal-pad"
                                placeholder="0.00"
                                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-900 dark:text-[#F4F4F5] mb-2.5"
                              />

                              {/* Nilai Lama & Nilai Baharu (RM) */}
                              <View className="flex-row gap-2 mb-2.5">
                                <View className="flex-1">
                                  <Text className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                                    Nilai Lama (RM)
                                  </Text>
                                  <TextInput
                                    placeholderTextColor={colors.placeholder}
                                    value={editHistPrevText}
                                    onChangeText={handleChangeHistPrev}
                                    keyboardType="decimal-pad"
                                    placeholder="0.00"
                                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-900 dark:text-[#F4F4F5]"
                                  />
                                </View>

                                <View className="flex-1">
                                  <Text className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                                    Nilai Baharu (RM)
                                  </Text>
                                  <TextInput
                                    placeholderTextColor={colors.placeholder}
                                    value={editHistNewText}
                                    onChangeText={handleChangeHistNew}
                                    keyboardType="decimal-pad"
                                    placeholder="0.00"
                                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-900 dark:text-[#F4F4F5]"
                                  />
                                </View>
                              </View>

                              {/* Nota Kemaskini */}
                              <Text className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                                Nota
                              </Text>
                              <TextInput
                                placeholderTextColor={colors.placeholder}
                                value={editHistNote}
                                onChangeText={setEditHistNote}
                                placeholder="Tulis nota kemaskini (pilihan)..."
                                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-2.5 py-2 text-xs text-zinc-900 dark:text-[#F4F4F5] mb-2.5"
                              />

                              {/* Actions: Batal | Simpan */}
                              <View className="flex-row items-center justify-end gap-2">
                                <Pressable
                                  onPress={() => setEditingHistoryId(null)}
                                  className="px-2.5 py-1.5 rounded-lg"
                                >
                                  <Text className="text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">
                                    Batal
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => handleSaveHistoryEntry(entry)}
                                  className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5]"
                                >
                                  <Text className="text-[11.5px] font-semibold text-white dark:text-[#0A0A0B]">
                                    Simpan
                                  </Text>
                                </Pressable>
                              </View>
                            </View>
                          );
                        }

                        return (
                          <View
                            key={entry.id}
                            className={`px-3.5 py-2.5 flex-row items-center justify-between gap-2 ${
                              idx > 0
                                ? 'border-t border-black/5 dark:border-white/5'
                                : ''
                            }`}
                          >
                            <View className="flex-1 min-w-0">
                              <Text className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                                {label}
                              </Text>
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[10.5px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5"
                              >
                                {formatCurrency(entry.previousValue, editingDebt.currency)} →{' '}
                                {formatCurrency(entry.newValue, editingDebt.currency)}
                              </Text>
                              {entry.note ? (
                                <Text
                                  numberOfLines={1}
                                  className="text-[10.5px] text-zinc-600 dark:text-zinc-300 mt-0.5"
                                >
                                  {entry.note}
                                </Text>
                              ) : null}
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 mt-0.5"
                              >
                                {formatDisplayDateTime(entry.createdAt)}
                              </Text>
                            </View>

                            <View className="flex-row items-center gap-1.5 shrink-0">
                              <View
                                className={`px-2 py-1 rounded-md border ${
                                  isPositiveEffect
                                    ? 'bg-emerald-500/10 border-emerald-500/20'
                                    : 'bg-amber-500/10 border-amber-500/20'
                                }`}
                              >
                                <Text
                                  style={{ fontVariant: ['tabular-nums'] }}
                                  className={`text-[11px] font-mono font-semibold ${
                                    isPositiveEffect
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {deltaText}
                                </Text>
                              </View>

                              <Pressable
                                onPress={() => startEditHistoryEntry(entry)}
                                hitSlop={6}
                                className="p-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                              >
                                <Pencil size={12} color={colors.iconStrong} />
                              </Pressable>

                              <Pressable
                                onPress={() => handleDeleteHistoryEntry(entry.id)}
                                hitSlop={6}
                                className="p-1.5 rounded-lg bg-red-500/10"
                              >
                                <Trash2 size={12} color={colors.danger} />
                              </Pressable>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : null}

              <View className="gap-2">
                <Pressable
                  onPress={handleSaveDebt}
                  className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
                >
                  <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                    {editingDebtId ? 'Kemaskini Rekod Hutang' : 'Simpan Rekod Hutang'}
                  </Text>
                </Pressable>

                {editingDebtId ? (
                  <Pressable
                    onPress={() => {
                      deleteDebt(editingDebtId);
                      setEditingDebtId(null);
                      setDebtModalVisible(false);
                    }}
                    className="bg-red-500/10 border border-red-500/20 rounded-lg py-2.5 flex-row items-center justify-center gap-1.5"
                  >
                    <Trash2 size={14} color={colors.danger} />
                    <Text className="text-red-600 dark:text-red-400 font-medium text-[13px]">
                      Padam Rekod Hutang
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 3: PRATONTON GAMBAR RESIT / SLIP ================= */}
      <Modal
        visible={Boolean(previewReceipt)}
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
                <View className="flex-row items-center gap-1.5">
                  <FileImage size={14} color={colors.success} />
                  <Text
                    numberOfLines={1}
                    className="text-sm font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                  >
                    {previewReceipt?.title}
                  </Text>
                </View>
                <Text className="text-[11px] font-mono text-zinc-500 mt-0.5">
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
