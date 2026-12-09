import { debtRepository } from '../repositories/debtRepository.web';
import { diaryRepository } from '../repositories/diaryRepository.web';
import { expenseRepository } from '../repositories/expenseRepository.web';
import { incomeRepository } from '../repositories/incomeRepository.web';
import { subscriptionRepository } from '../repositories/subscriptionRepository.web';
import { taskFolderRepository } from '../repositories/taskFolderRepository.web';
import { taskRepository } from '../repositories/taskRepository.web';
import { nowIsoUtc } from '../utils/id';
import type {
  AppBackupData,
  AppBackupPayload,
  ImportSummary,
} from './backupService';

const KEYS = {
  taskFolders: 'myrutin_task_folders',
  tasks: 'myrutin_tasks',
  taskCompletions: 'myrutin_task_completions',
  subscriptions: 'myrutin_subscriptions',
  expenses: 'myrutin_expenses',
  incomes: 'myrutin_incomes',
  debts: 'myrutin_debts',
  diaryEntries: 'myrutin_diary_entries',
} as const;

function parseBackupPayload(rawJson: string): AppBackupData {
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

function replaceForUser(key: string, userId: string, nextForUser: any[]): void {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    const existing = raw ? JSON.parse(raw) : [];
    const others = Array.isArray(existing)
      ? existing.filter((item: any) => item?.userId !== userId)
      : [];
    globalThis.localStorage?.setItem(key, JSON.stringify([...others, ...nextForUser]));
  } catch {
    globalThis.localStorage?.setItem(key, JSON.stringify(nextForUser));
  }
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

    const normalizedFolders = data.taskFolders.map((f) => ({
      ...f,
      userId,
      parentId: f.parentId ?? null,
      sortOrder: f.sortOrder ?? 0,
      createdAt: f.createdAt || now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    }));

    const normalizedTasks = data.tasks.map((t) => ({
      ...t,
      userId,
      folderId: t.folderId ?? null,
      daysOfWeek: Array.isArray(t.daysOfWeek) ? t.daysOfWeek : [],
      isActive: t.isActive !== false,
      createdAt: t.createdAt || now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    }));

    const validTaskIds = new Set(normalizedTasks.map((t) => t.id));
    const normalizedCompletions = data.taskCompletions
      .filter((c) => validTaskIds.has(c.taskId))
      .map((c) => ({
        ...c,
        userId,
        status: c.status ?? 'completed',
        createdAt: c.createdAt || now,
        updatedAt: now,
        deletedAt: null,
        isSynced: false,
      }));

    const normalizedSubs = data.subscriptions.map((s) => ({
      ...s,
      userId,
      seriesId: s.seriesId ?? s.id,
      currency: s.currency ?? 'MYR',
      billingCycle: s.billingCycle ?? 'monthly',
      alertDaysBefore: Array.isArray(s.alertDaysBefore) ? s.alertDaysBefore : [7, 3, 1],
      status: s.status ?? 'active',
      paidCycles:
        s.paidCycles && typeof s.paidCycles === 'object' ? s.paidCycles : {},
      createdAt: s.createdAt || now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    }));

    const normalizedExpenses = data.expenses.map((e) => ({
      ...e,
      userId,
      currency: e.currency ?? 'MYR',
      category: e.category ?? 'Lain-lain',
      isPaid: e.isPaid !== false,
      createdAt: e.createdAt || now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    }));

    const normalizedIncomes = data.incomes.map((i) => ({
      ...i,
      userId,
      currency: i.currency ?? 'MYR',
      category: i.category ?? 'Gaji',
      createdAt: i.createdAt || now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    }));

    const normalizedDebts = data.debts.map((d) => {
      const paidAmount = Math.max(0, d.paidAmount ?? 0);
      const isSettled = d.amount > 0 && paidAmount >= d.amount;
      return {
        ...d,
        userId,
        debtType: d.debtType ?? 'taken',
        paidAmount: Math.min(d.amount, paidAmount),
        currency: d.currency ?? 'MYR',
        isSettled,
        history: Array.isArray(d.history) ? d.history : [],
        createdAt: d.createdAt || now,
        updatedAt: now,
        deletedAt: null,
        isSynced: false,
      };
    });

    const normalizedDiary = data.diaryEntries.map((entry) => ({
      ...entry,
      userId,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      createdAt: entry.createdAt || now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    }));

    replaceForUser(KEYS.taskFolders, userId, normalizedFolders);
    replaceForUser(KEYS.tasks, userId, normalizedTasks);
    replaceForUser(KEYS.taskCompletions, userId, normalizedCompletions);
    replaceForUser(KEYS.subscriptions, userId, normalizedSubs);
    replaceForUser(KEYS.expenses, userId, normalizedExpenses);
    replaceForUser(KEYS.incomes, userId, normalizedIncomes);
    replaceForUser(KEYS.debts, userId, normalizedDebts);
    replaceForUser(KEYS.diaryEntries, userId, normalizedDiary);

    return {
      taskFolders: normalizedFolders.length,
      tasks: normalizedTasks.length,
      taskCompletions: normalizedCompletions.length,
      subscriptions: normalizedSubs.length,
      expenses: normalizedExpenses.length,
      incomes: normalizedIncomes.length,
      debts: normalizedDebts.length,
      diaryEntries: normalizedDiary.length,
    };
  },
};
