export type RecurrenceType = 'once' | 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type TaskCompletionStatus = 'completed' | 'skipped';

export type BillingCycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export type DebtType = 'given' | 'taken';

export type DiaryMood = 'productive' | 'happy' | 'calm' | 'tired';

export type SyncState = 'synced' | 'syncing' | 'offline';

export interface TaskFolder {
  id: string;
  userId: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface Task {
  id: string;
  userId: string;
  folderId: string | null;
  title: string;
  description: string | null;
  recurrenceType: RecurrenceType;
  /** Array of weekday numbers (0=Sun..6=Sat or 1=Mon..7=Sun; we use 1=Isnin..7=Ahad consistently) */
  daysOfWeek: number[];
  /** HH:mm e.g. "08:00" */
  startTime: string | null;
  /** HH:mm e.g. "10:00" */
  endTime: string | null;
  remindBeforeMins: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface TaskCompletion {
  id: string;
  userId: string;
  taskId: string;
  /** YYYY-MM-DD */
  scheduledDate: string;
  status: TaskCompletionStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface SubscriptionCyclePayment {
  paidAt: string;
  receiptUri: string | null;
  receiptName: string | null;
}

export interface Subscription {
  id: string;
  userId: string;
  /** Groups historical & forward-updated versions of the same commitment */
  seriesId: string | null;
  serviceName: string;
  amount: number;
  currency: string;
  billingCycle: BillingCycle;
  /** Optional start billing date YYYY-MM-DD (null = sentiasa ada) */
  startDate: string | null;
  /** Optional end billing date YYYY-MM-DD (null = berterusan / tiada tamat) */
  endDate: string | null;
  /** Legacy / next billing date YYYY-MM-DD or null */
  nextBillingDate: string | null;
  alertDaysBefore: number[];
  paymentMethod: string | null;
  status: SubscriptionStatus;
  /** Map of billing cycle key (e.g. "2026-12") -> payment + receipt record */
  paidCycles?: Record<string, SubscriptionCyclePayment>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface Expense {
  id: string;
  userId: string;
  itemName: string;
  amount: number;
  currency: string;
  category: string;
  /** YYYY-MM-DD */
  expenseDate: string;
  /** True when already paid; false when scheduled to be paid later */
  isPaid: boolean;
  /** Scheduled payment date YYYY-MM-DD (alerts on Hari Ini 3 days prior) */
  dueDate: string | null;
  /** Optional scheduled payment time HH:mm */
  dueTime: string | null;
  receiptUri: string | null;
  receiptName: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface Income {
  id: string;
  userId: string;
  sourceName: string;
  amount: number;
  currency: string;
  category: string;
  /** YYYY-MM-DD */
  incomeDate: string;
  notes: string | null;
  receiptUri: string | null;
  receiptName: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface DebtHistoryEntry {
  id: string;
  /** ISO timestamp */
  createdAt: string;
  /** 'amount' = perubahan jumlah hutang, 'payment' = perubahan jumlah sudah dibayar */
  field: 'amount' | 'payment';
  previousValue: number;
  newValue: number;
  /** newValue - previousValue (+ penambahan, - pengurangan) */
  delta: number;
  /** Optional note/reason for the update */
  note?: string | null;
  /** Optional receipt/proof attached to this specific update */
  receiptUri?: string | null;
  receiptName?: string | null;
}

export interface Debt {
  id: string;
  userId: string;
  /** 'given' = Memberi Hutang, 'taken' = Berhutang */
  debtType: DebtType;
  personName: string;
  title: string | null;
  amount: number;
  paidAmount: number;
  currency: string;
  /** YYYY-MM-DD */
  debtDate: string;
  /** Optional target settlement date YYYY-MM-DD */
  dueDate: string | null;
  isSettled: boolean;
  notes: string | null;
  receiptUri: string | null;
  receiptName: string | null;
  history: DebtHistoryEntry[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}

export interface DiaryEntry {
  id: string;
  userId: string;
  /** YYYY-MM-DD */
  entryDate: string;
  title: string;
  content: string;
  mood: DiaryMood | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isSynced: boolean;
}
