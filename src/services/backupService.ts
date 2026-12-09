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
import { debtRepository } from '../repositories/debtRepository';
import { diaryRepository } from '../repositories/diaryRepository';
import { expenseRepository } from '../repositories/expenseRepository';
import { incomeRepository } from '../repositories/incomeRepository';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import { taskFolderRepository } from '../repositories/taskFolderRepository';
import { taskRepository } from '../repositories/taskRepository';
import type {
  Debt,
  DiaryEntry,
  Expense,
  Income,
  Subscription,
  Task,
  TaskCompletion,
  TaskFolder,
} from '../types/models';
import { nowIsoUtc } from '../utils/id';

export interface AppBackupData {
  taskFolders: TaskFolder[];
  tasks: Task[];
  taskCompletions: TaskCompletion[];
  subscriptions: Subscription[];
  expenses: Expense[];
  incomes: Income[];
  debts: Debt[];
  diaryEntries: DiaryEntry[];
}

export interface AppBackupPayload {
  app: 'appTracker';
  version: 1;
  exportedAt: string;
  data: AppBackupData;
}

export interface ImportSummary {
  taskFolders: number;
  tasks: number;
  taskCompletions: number;
  subscriptions: number;
  expenses: number;
  incomes: number;
  debts: number;
  diaryEntries: number;
}

export function parseBackupPayload(rawJson: string): AppBackupData {
  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Format JSON tidak sah. Sila semak fail backup anda.');
  }

  const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (!data || typeof data !== 'object') {
    throw new Error('Struktur fail backup tidak sah.');
  }

  const hasAnyKnownKey =
    Array.isArray(data.taskFolders) ||
    Array.isArray(data.tasks) ||
    Array.isArray(data.taskCompletions) ||
    Array.isArray(data.subscriptions) ||
    Array.isArray(data.expenses) ||
    Array.isArray(data.incomes) ||
    Array.isArray(data.debts) ||
    Array.isArray(data.diaryEntries);

  if (!hasAnyKnownKey) {
    throw new Error('Fail JSON tidak mengandungi data appTracker yang sah.');
  }

  return {
    taskFolders: Array.isArray(data.taskFolders) ? data.taskFolders : [],
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    taskCompletions: Array.isArray(data.taskCompletions) ? data.taskCompletions : [],
    subscriptions: Array.isArray(data.subscriptions) ? data.subscriptions : [],
    expenses: Array.isArray(data.expenses) ? data.expenses : [],
    incomes: Array.isArray(data.incomes) ? data.incomes : [],
    debts: Array.isArray(data.debts) ? data.debts : [],
    diaryEntries: Array.isArray(data.diaryEntries) ? data.diaryEntries : [],
  };
}

export const backupService = {
  exportAll(userId: string): string {
    const payload: AppBackupPayload = {
      app: 'appTracker',
      version: 1,
      exportedAt: nowIsoUtc(),
      data: {
        taskFolders: taskFolderRepository.getAll(userId),
        tasks: taskRepository.getAllActive(userId),
        taskCompletions: taskRepository.getAllCompletions(userId),
        subscriptions: subscriptionRepository.getAll(userId),
        expenses: expenseRepository.getAll(userId),
        incomes: incomeRepository.getAll(userId),
        debts: debtRepository.getAll(userId),
        diaryEntries: diaryRepository.getAll(userId),
      },
    };
    return JSON.stringify(payload, null, 2);
  },

  importAll(userId: string, rawJson: string): ImportSummary {
    const data = parseBackupPayload(rawJson);
    const now = nowIsoUtc();

    db.delete(taskCompletions).where(eq(taskCompletions.user_id, userId)).run();
    db.delete(tasks).where(eq(tasks.user_id, userId)).run();
    db.delete(taskFolders).where(eq(taskFolders.user_id, userId)).run();
    db.delete(subscriptions).where(eq(subscriptions.user_id, userId)).run();
    db.delete(expenses).where(eq(expenses.user_id, userId)).run();
    db.delete(incomes).where(eq(incomes.user_id, userId)).run();
    db.delete(debts).where(eq(debts.user_id, userId)).run();
    db.delete(diaryEntries).where(eq(diaryEntries.user_id, userId)).run();

    for (const f of data.taskFolders) {
      db.insert(taskFolders)
        .values({
          id: f.id,
          user_id: userId,
          parent_id: f.parentId ?? null,
          name: f.name,
          sort_order: f.sortOrder ?? 0,
          created_at: f.createdAt || now,
          updated_at: now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    const validTaskIds = new Set<string>();
    for (const t of data.tasks) {
      validTaskIds.add(t.id);
      db.insert(tasks)
        .values({
          id: t.id,
          user_id: userId,
          folder_id: t.folderId ?? null,
          title: t.title,
          description: t.description ?? null,
          recurrence_type: t.recurrenceType ?? 'once',
          days_of_week: JSON.stringify(Array.isArray(t.daysOfWeek) ? t.daysOfWeek : []),
          start_time: t.startTime ?? null,
          end_time: t.endTime ?? null,
          remind_before_mins: t.remindBeforeMins ?? 0,
          is_active: t.isActive === false ? 0 : 1,
          created_at: t.createdAt || now,
          updated_at: t.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    let importedCompletions = 0;
    for (const c of data.taskCompletions) {
      if (!validTaskIds.has(c.taskId)) continue;
      importedCompletions += 1;
      db.insert(taskCompletions)
        .values({
          id: c.id,
          user_id: userId,
          task_id: c.taskId,
          scheduled_date: c.scheduledDate,
          status: c.status ?? 'completed',
          completed_at: c.completedAt ?? null,
          created_at: c.createdAt || now,
          updated_at: c.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    for (const s of data.subscriptions) {
      db.insert(subscriptions)
        .values({
          id: s.id,
          user_id: userId,
          series_id: s.seriesId ?? s.id,
          service_name: s.serviceName,
          amount: s.amount,
          currency: s.currency ?? 'MYR',
          billing_cycle: s.billingCycle ?? 'monthly',
          next_billing_date: s.nextBillingDate ?? '',
          start_date: s.startDate ?? null,
          end_date: s.endDate ?? null,
          alert_days_before: JSON.stringify(
            Array.isArray(s.alertDaysBefore) ? s.alertDaysBefore : [7, 3, 1]
          ),
          payment_method: s.paymentMethod ?? null,
          status: s.status ?? 'active',
          paid_cycles: JSON.stringify(
            s.paidCycles && typeof s.paidCycles === 'object' ? s.paidCycles : {}
          ),
          created_at: s.createdAt || now,
          updated_at: s.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    for (const e of data.expenses) {
      db.insert(expenses)
        .values({
          id: e.id,
          user_id: userId,
          item_name: e.itemName,
          amount: e.amount,
          currency: e.currency ?? 'MYR',
          category: e.category ?? 'Lain-lain',
          expense_date: e.expenseDate,
          is_paid: e.isPaid === false ? 0 : 1,
          due_date: e.dueDate ?? null,
          due_time: e.dueTime ?? null,
          receipt_uri: e.receiptUri ?? null,
          receipt_name: e.receiptName ?? null,
          created_at: e.createdAt || now,
          updated_at: e.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    for (const i of data.incomes) {
      db.insert(incomes)
        .values({
          id: i.id,
          user_id: userId,
          source_name: i.sourceName,
          amount: i.amount,
          currency: i.currency ?? 'MYR',
          category: i.category ?? 'Gaji',
          income_date: i.incomeDate,
          notes: i.notes ?? null,
          receipt_uri: i.receiptUri ?? null,
          receipt_name: i.receiptName ?? null,
          created_at: i.createdAt || now,
          updated_at: i.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    for (const d of data.debts) {
      const paidAmount = Math.max(0, d.paidAmount ?? 0);
      const isSettled = d.amount > 0 && paidAmount >= d.amount;
      db.insert(debts)
        .values({
          id: d.id,
          user_id: userId,
          debt_type: d.debtType ?? 'taken',
          person_name: d.personName,
          title: d.title ?? null,
          amount: d.amount,
          paid_amount: Math.min(d.amount, paidAmount),
          currency: d.currency ?? 'MYR',
          debt_date: d.debtDate,
          due_date: d.dueDate ?? null,
          is_settled: isSettled ? 1 : 0,
          notes: d.notes ?? null,
          receipt_uri: d.receiptUri ?? null,
          receipt_name: d.receiptName ?? null,
          history: JSON.stringify(Array.isArray(d.history) ? d.history : []),
          created_at: d.createdAt || now,
          updated_at: d.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    for (const entry of data.diaryEntries) {
      db.insert(diaryEntries)
        .values({
          id: entry.id,
          user_id: userId,
          entry_date: entry.entryDate,
          title: entry.title ?? '',
          content: entry.content ?? '',
          mood: entry.mood ?? null,
          tags: JSON.stringify(Array.isArray(entry.tags) ? entry.tags : []),
          created_at: entry.createdAt || now,
          updated_at: entry.updatedAt || now,
          deleted_at: null,
          is_synced: 0,
        })
        .run();
    }

    return {
      taskFolders: data.taskFolders.length,
      tasks: data.tasks.length,
      taskCompletions: importedCompletions,
      subscriptions: data.subscriptions.length,
      expenses: data.expenses.length,
      incomes: data.incomes.length,
      debts: data.debts.length,
      diaryEntries: data.diaryEntries.length,
    };
  },
};
