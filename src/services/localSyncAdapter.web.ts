import type { SyncBundle, SyncTableKey } from './localSyncAdapter';

const STORAGE_KEYS: Record<SyncTableKey, string> = {
  task_folders: 'myrutin_task_folders',
  tasks: 'myrutin_tasks',
  task_completions: 'myrutin_task_completions',
  subscriptions: 'myrutin_subscriptions',
  expenses: 'myrutin_expenses',
  incomes: 'myrutin_incomes',
  debts: 'myrutin_debts',
  diary_entries: 'myrutin_diary_entries',
};

function readList<T>(key: string): T[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeList(key: string, items: unknown[]): void {
  globalThis.localStorage?.setItem(key, JSON.stringify(items));
}

function mapRemoteRowToModel(table: SyncTableKey, row: any): any {
  const updatedAt = row.updated_at || row.created_at || new Date().toISOString();
  const createdAt = row.created_at || updatedAt;

  switch (table) {
    case 'task_folders':
      return {
        id: row.id,
        userId: row.user_id,
        parentId: row.parent_id ?? null,
        name: row.name,
        sortOrder: row.sort_order ?? 0,
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'tasks':
      return {
        id: row.id,
        userId: row.user_id,
        folderId: row.folder_id ?? null,
        title: row.title,
        description: row.description ?? null,
        recurrenceType: row.recurrence_type ?? 'once',
        daysOfWeek: Array.isArray(row.days_of_week) ? row.days_of_week : [],
        startTime: row.start_time ?? null,
        endTime: row.end_time ?? null,
        remindBeforeMins: row.remind_before_mins ?? 0,
        isActive: row.is_active !== false,
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'task_completions':
      return {
        id: row.id,
        userId: row.user_id,
        taskId: row.task_id,
        scheduledDate: row.scheduled_date,
        status: row.status ?? 'completed',
        completedAt: row.completed_at ?? null,
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'subscriptions':
      return {
        id: row.id,
        userId: row.user_id,
        seriesId: row.series_id ?? row.id,
        serviceName: row.service_name,
        amount: Number(row.amount ?? 0),
        currency: row.currency ?? 'MYR',
        billingCycle: row.billing_cycle ?? 'monthly',
        startDate: row.start_date ?? null,
        endDate: row.end_date ?? null,
        nextBillingDate: row.next_billing_date ?? null,
        alertDaysBefore: Array.isArray(row.alert_days_before) ? row.alert_days_before : [7, 3, 1],
        paymentMethod: row.payment_method ?? null,
        status: row.status ?? 'active',
        paidCycles:
          row.paid_cycles && typeof row.paid_cycles === 'object' && !Array.isArray(row.paid_cycles)
            ? row.paid_cycles
            : {},
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'expenses':
      return {
        id: row.id,
        userId: row.user_id,
        itemName: row.item_name,
        amount: Number(row.amount ?? 0),
        currency: row.currency ?? 'MYR',
        category: row.category ?? 'Lain-lain',
        expenseDate: row.expense_date,
        isPaid: row.is_paid !== false,
        dueDate: row.due_date ?? null,
        dueTime: row.due_time ?? null,
        receiptUri: row.receipt_uri ?? null,
        receiptName: row.receipt_name ?? null,
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'incomes':
      return {
        id: row.id,
        userId: row.user_id,
        sourceName: row.source_name,
        amount: Number(row.amount ?? 0),
        currency: row.currency ?? 'MYR',
        category: row.category ?? 'Gaji',
        incomeDate: row.income_date,
        notes: row.notes ?? null,
        receiptUri: row.receipt_uri ?? null,
        receiptName: row.receipt_name ?? null,
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'debts':
      return {
        id: row.id,
        userId: row.user_id,
        debtType: row.debt_type ?? 'taken',
        personName: row.person_name,
        title: row.title ?? null,
        amount: Number(row.amount ?? 0),
        paidAmount: Number(row.paid_amount ?? 0),
        currency: row.currency ?? 'MYR',
        debtDate: row.debt_date,
        dueDate: row.due_date ?? null,
        isSettled: Boolean(row.is_settled),
        notes: row.notes ?? null,
        receiptUri: row.receipt_uri ?? null,
        receiptName: row.receipt_name ?? null,
        history: Array.isArray(row.history) ? row.history : [],
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
    case 'diary_entries':
      return {
        id: row.id,
        userId: row.user_id,
        entryDate: row.entry_date,
        title: row.title ?? '',
        content: row.content ?? '',
        mood: row.mood ?? null,
        tags: Array.isArray(row.tags) ? row.tags : [],
        createdAt,
        updatedAt,
        deletedAt: row.deleted_at ?? null,
        isSynced: true,
      };
  }
}

export const localSyncAdapter = {
  adoptLocalDataForUser(fromUserId: string, toUserId: string): void {
    if (!fromUserId || !toUserId || fromUserId === toUserId) return;
    (Object.keys(STORAGE_KEYS) as SyncTableKey[]).forEach((table) => {
      const key = STORAGE_KEYS[table];
      const list = readList<any>(key);
      let changed = false;
      const next = list.map((item) => {
        if (item.userId === fromUserId) {
          changed = true;
          return { ...item, userId: toUserId, isSynced: false };
        }
        return item;
      });
      if (changed) writeList(key, next);
    });
  },

  getUnsyncedBundle(userId: string): SyncBundle {
    return {
      task_folders: readList<any>(STORAGE_KEYS.task_folders).filter((r) => r.userId === userId && !r.isSynced),
      tasks: readList<any>(STORAGE_KEYS.tasks).filter((r) => r.userId === userId && !r.isSynced),
      task_completions: readList<any>(STORAGE_KEYS.task_completions).filter((r) => r.userId === userId && !r.isSynced),
      subscriptions: readList<any>(STORAGE_KEYS.subscriptions).filter((r) => r.userId === userId && !r.isSynced),
      expenses: readList<any>(STORAGE_KEYS.expenses).filter((r) => r.userId === userId && !r.isSynced),
      incomes: readList<any>(STORAGE_KEYS.incomes).filter((r) => r.userId === userId && !r.isSynced),
      debts: readList<any>(STORAGE_KEYS.debts).filter((r) => r.userId === userId && !r.isSynced),
      diary_entries: readList<any>(STORAGE_KEYS.diary_entries).filter((r) => r.userId === userId && !r.isSynced),
    };
  },

  markSynced(table: SyncTableKey, ids: string[]): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const key = STORAGE_KEYS[table];
    const list = readList<any>(key);
    const next = list.map((item) =>
      idSet.has(item.id) ? { ...item, isSynced: true } : item
    );
    writeList(key, next);
  },

  mergeRemoteRow(table: SyncTableKey, row: any): boolean {
    if (!row?.id) return false;
    const mapped = mapRemoteRowToModel(table, row);
    const key = STORAGE_KEYS[table];
    const list = readList<any>(key);
    const idx = list.findIndex((item) => item.id === mapped.id);

    if (idx >= 0) {
      if (list[idx].updatedAt && list[idx].updatedAt > mapped.updatedAt) {
        return false;
      }
      list[idx] = mapped;
    } else {
      list.push(mapped);
    }
    writeList(key, list);
    return true;
  },
};
