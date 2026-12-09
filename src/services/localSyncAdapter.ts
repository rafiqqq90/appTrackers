import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import {
  debts,
  diaryEntries,
  expenses,
  incomes,
  subscriptions,
  taskCompletions,
  taskFolders,
  tasks,
} from '../db/schema';
import type {
  Debt,
  DebtHistoryEntry,
  DiaryEntry,
  Expense,
  Income,
  Subscription,
  Task,
  TaskCompletion,
  TaskFolder,
} from '../types/models';

export type SyncTableKey =
  | 'task_folders'
  | 'tasks'
  | 'task_completions'
  | 'subscriptions'
  | 'expenses'
  | 'incomes'
  | 'debts'
  | 'diary_entries';

export interface SyncBundle {
  task_folders: TaskFolder[];
  tasks: Task[];
  task_completions: TaskCompletion[];
  subscriptions: Subscription[];
  expenses: Expense[];
  incomes: Income[];
  debts: Debt[];
  diary_entries: DiaryEntry[];
}

function safeJsonArray<T>(raw: string | null | undefined, fallback: T[] = []): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export const localSyncAdapter = {
  /** Moves offline default-user local rows to the authenticated Supabase userId */
  adoptLocalDataForUser(fromUserId: string, toUserId: string): void {
    if (!fromUserId || !toUserId || fromUserId === toUserId) return;
    db.update(taskFolders).set({ user_id: toUserId, is_synced: 0 }).where(eq(taskFolders.user_id, fromUserId)).run();
    db.update(tasks).set({ user_id: toUserId, is_synced: 0 }).where(eq(tasks.user_id, fromUserId)).run();
    db.update(taskCompletions).set({ user_id: toUserId, is_synced: 0 }).where(eq(taskCompletions.user_id, fromUserId)).run();
    db.update(subscriptions).set({ user_id: toUserId, is_synced: 0 }).where(eq(subscriptions.user_id, fromUserId)).run();
    db.update(expenses).set({ user_id: toUserId, is_synced: 0 }).where(eq(expenses.user_id, fromUserId)).run();
    db.update(incomes).set({ user_id: toUserId, is_synced: 0 }).where(eq(incomes.user_id, fromUserId)).run();
    db.update(debts).set({ user_id: toUserId, is_synced: 0 }).where(eq(debts.user_id, fromUserId)).run();
    db.update(diaryEntries).set({ user_id: toUserId, is_synced: 0 }).where(eq(diaryEntries.user_id, fromUserId)).run();
  },

  /** Returns all unsynced local rows (including soft-deleted rows) for push */
  getUnsyncedBundle(userId: string): SyncBundle {
    const folderRows = db.select().from(taskFolders).where(eq(taskFolders.user_id, userId)).all();
    const taskRows = db.select().from(tasks).where(eq(tasks.user_id, userId)).all();
    const compRows = db.select().from(taskCompletions).where(eq(taskCompletions.user_id, userId)).all();
    const subRows = db.select().from(subscriptions).where(eq(subscriptions.user_id, userId)).all();
    const expRows = db.select().from(expenses).where(eq(expenses.user_id, userId)).all();
    const incRows = db.select().from(incomes).where(eq(incomes.user_id, userId)).all();
    const debtRows = db.select().from(debts).where(eq(debts.user_id, userId)).all();
    const diaryRows = db.select().from(diaryEntries).where(eq(diaryEntries.user_id, userId)).all();

    return {
      task_folders: folderRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          parentId: r.parent_id ?? null,
          name: r.name,
          sortOrder: r.sort_order ?? 0,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      tasks: taskRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          folderId: r.folder_id ?? null,
          title: r.title,
          description: r.description ?? null,
          recurrenceType: r.recurrence_type as Task['recurrenceType'],
          daysOfWeek: safeJsonArray<number>(r.days_of_week),
          startTime: r.start_time ?? null,
          endTime: r.end_time ?? null,
          remindBeforeMins: r.remind_before_mins ?? 0,
          isActive: r.is_active !== 0,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      task_completions: compRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          taskId: r.task_id,
          scheduledDate: r.scheduled_date,
          status: r.status as TaskCompletion['status'],
          completedAt: r.completed_at ?? null,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      subscriptions: subRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          seriesId: r.series_id ?? r.id,
          serviceName: r.service_name,
          amount: r.amount,
          currency: r.currency ?? 'MYR',
          billingCycle: r.billing_cycle as Subscription['billingCycle'],
          startDate: r.start_date ?? null,
          endDate: r.end_date ?? null,
          nextBillingDate: r.next_billing_date || null,
          alertDaysBefore: safeJsonArray<number>(r.alert_days_before, [7, 3, 1]),
          paymentMethod: r.payment_method ?? null,
          status: r.status as Subscription['status'],
          paidCycles: (() => {
            try {
              const p = JSON.parse(r.paid_cycles || '{}');
              return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
            } catch {
              return {};
            }
          })(),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      expenses: expRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          itemName: r.item_name,
          amount: r.amount,
          currency: r.currency ?? 'MYR',
          category: r.category ?? 'Lain-lain',
          expenseDate: r.expense_date,
          isPaid: r.is_paid !== 0,
          dueDate: r.due_date ?? null,
          dueTime: r.due_time ?? null,
          receiptUri: r.receipt_uri ?? null,
          receiptName: r.receipt_name ?? null,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      incomes: incRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          sourceName: r.source_name,
          amount: r.amount,
          currency: r.currency ?? 'MYR',
          category: r.category ?? 'Gaji',
          incomeDate: r.income_date,
          notes: r.notes ?? null,
          receiptUri: r.receipt_uri ?? null,
          receiptName: r.receipt_name ?? null,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      debts: debtRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          debtType: r.debt_type as Debt['debtType'],
          personName: r.person_name,
          title: r.title ?? null,
          amount: r.amount,
          paidAmount: r.paid_amount ?? 0,
          currency: r.currency ?? 'MYR',
          debtDate: r.debt_date,
          dueDate: r.due_date ?? null,
          isSettled: r.is_settled !== 0,
          notes: r.notes ?? null,
          receiptUri: r.receipt_uri ?? null,
          receiptName: r.receipt_name ?? null,
          history: safeJsonArray<DebtHistoryEntry>(r.history),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
      diary_entries: diaryRows
        .filter((r) => r.is_synced === 0)
        .map((r) => ({
          id: r.id,
          userId: r.user_id,
          entryDate: r.entry_date,
          title: r.title ?? '',
          content: r.content ?? '',
          mood: (r.mood ?? null) as DiaryEntry['mood'],
          tags: safeJsonArray<string>(r.tags),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at ?? null,
          isSynced: false,
        })),
    };
  },

  markSynced(table: SyncTableKey, ids: string[]): void {
    if (ids.length === 0) return;
    for (const id of ids) {
      switch (table) {
        case 'task_folders':
          db.update(taskFolders).set({ is_synced: 1 }).where(eq(taskFolders.id, id)).run();
          break;
        case 'tasks':
          db.update(tasks).set({ is_synced: 1 }).where(eq(tasks.id, id)).run();
          break;
        case 'task_completions':
          db.update(taskCompletions).set({ is_synced: 1 }).where(eq(taskCompletions.id, id)).run();
          break;
        case 'subscriptions':
          db.update(subscriptions).set({ is_synced: 1 }).where(eq(subscriptions.id, id)).run();
          break;
        case 'expenses':
          db.update(expenses).set({ is_synced: 1 }).where(eq(expenses.id, id)).run();
          break;
        case 'incomes':
          db.update(incomes).set({ is_synced: 1 }).where(eq(incomes.id, id)).run();
          break;
        case 'debts':
          db.update(debts).set({ is_synced: 1 }).where(eq(debts.id, id)).run();
          break;
        case 'diary_entries':
          db.update(diaryEntries).set({ is_synced: 1 }).where(eq(diaryEntries.id, id)).run();
          break;
      }
    }
  },

  /** Merges remote Supabase rows into SQLite using Last-Write-Wins (updatedAt) */
  mergeRemoteRow(table: SyncTableKey, row: any): boolean {
    const id = row?.id;
    if (!id) return false;
    const remoteUpdated = row.updated_at || row.created_at || new Date().toISOString();

    switch (table) {
      case 'task_folders': {
        const existing = db.select().from(taskFolders).where(eq(taskFolders.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          parent_id: row.parent_id ?? null,
          name: row.name,
          sort_order: row.sort_order ?? 0,
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(taskFolders).set(values).where(eq(taskFolders.id, id)).run();
        else db.insert(taskFolders).values(values).run();
        return true;
      }
      case 'tasks': {
        const existing = db.select().from(tasks).where(eq(tasks.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          folder_id: row.folder_id ?? null,
          title: row.title,
          description: row.description ?? null,
          recurrence_type: row.recurrence_type ?? 'once',
          days_of_week: JSON.stringify(Array.isArray(row.days_of_week) ? row.days_of_week : []),
          start_time: row.start_time ?? null,
          end_time: row.end_time ?? null,
          remind_before_mins: row.remind_before_mins ?? 0,
          is_active: row.is_active === false ? 0 : 1,
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(tasks).set(values).where(eq(tasks.id, id)).run();
        else db.insert(tasks).values(values).run();
        return true;
      }
      case 'task_completions': {
        const existing = db.select().from(taskCompletions).where(eq(taskCompletions.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          task_id: row.task_id,
          scheduled_date: row.scheduled_date,
          status: row.status ?? 'completed',
          completed_at: row.completed_at ?? null,
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(taskCompletions).set(values).where(eq(taskCompletions.id, id)).run();
        else db.insert(taskCompletions).values(values).run();
        return true;
      }
      case 'subscriptions': {
        const existing = db.select().from(subscriptions).where(eq(subscriptions.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          series_id: row.series_id ?? id,
          service_name: row.service_name,
          amount: Number(row.amount ?? 0),
          currency: row.currency ?? 'MYR',
          billing_cycle: row.billing_cycle ?? 'monthly',
          next_billing_date: row.next_billing_date ?? '',
          start_date: row.start_date ?? null,
          end_date: row.end_date ?? null,
          alert_days_before: JSON.stringify(Array.isArray(row.alert_days_before) ? row.alert_days_before : [7, 3, 1]),
          payment_method: row.payment_method ?? null,
          status: row.status ?? 'active',
          paid_cycles: JSON.stringify(
            row.paid_cycles && typeof row.paid_cycles === 'object' ? row.paid_cycles : {}
          ),
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(subscriptions).set(values).where(eq(subscriptions.id, id)).run();
        else db.insert(subscriptions).values(values).run();
        return true;
      }
      case 'expenses': {
        const existing = db.select().from(expenses).where(eq(expenses.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          item_name: row.item_name,
          amount: Number(row.amount ?? 0),
          currency: row.currency ?? 'MYR',
          category: row.category ?? 'Lain-lain',
          expense_date: row.expense_date,
          is_paid: row.is_paid === false ? 0 : 1,
          due_date: row.due_date ?? null,
          due_time: row.due_time ?? null,
          receipt_uri: row.receipt_uri ?? null,
          receipt_name: row.receipt_name ?? null,
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(expenses).set(values).where(eq(expenses.id, id)).run();
        else db.insert(expenses).values(values).run();
        return true;
      }
      case 'incomes': {
        const existing = db.select().from(incomes).where(eq(incomes.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          source_name: row.source_name,
          amount: Number(row.amount ?? 0),
          currency: row.currency ?? 'MYR',
          category: row.category ?? 'Gaji',
          income_date: row.income_date,
          notes: row.notes ?? null,
          receipt_uri: row.receipt_uri ?? null,
          receipt_name: row.receipt_name ?? null,
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(incomes).set(values).where(eq(incomes.id, id)).run();
        else db.insert(incomes).values(values).run();
        return true;
      }
      case 'debts': {
        const existing = db.select().from(debts).where(eq(debts.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          debt_type: row.debt_type ?? 'taken',
          person_name: row.person_name,
          title: row.title ?? null,
          amount: Number(row.amount ?? 0),
          paid_amount: Number(row.paid_amount ?? 0),
          currency: row.currency ?? 'MYR',
          debt_date: row.debt_date,
          due_date: row.due_date ?? null,
          is_settled: row.is_settled ? 1 : 0,
          notes: row.notes ?? null,
          receipt_uri: row.receipt_uri ?? null,
          receipt_name: row.receipt_name ?? null,
          history: JSON.stringify(Array.isArray(row.history) ? row.history : []),
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(debts).set(values).where(eq(debts.id, id)).run();
        else db.insert(debts).values(values).run();
        return true;
      }
      case 'diary_entries': {
        const existing = db.select().from(diaryEntries).where(eq(diaryEntries.id, id)).get();
        if (existing && existing.updated_at > remoteUpdated) return false;
        const values = {
          id,
          user_id: row.user_id,
          entry_date: row.entry_date,
          title: row.title ?? '',
          content: row.content ?? '',
          mood: row.mood ?? null,
          tags: JSON.stringify(Array.isArray(row.tags) ? row.tags : []),
          created_at: row.created_at || remoteUpdated,
          updated_at: remoteUpdated,
          deleted_at: row.deleted_at ?? null,
          is_synced: 1,
        };
        if (existing) db.update(diaryEntries).set(values).where(eq(diaryEntries.id, id)).run();
        else db.insert(diaryEntries).values(values).run();
        return true;
      }
    }
  },
};
