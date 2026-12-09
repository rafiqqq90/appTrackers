import type { Debt, DebtHistoryEntry } from '../types/models';
import { generateId, nowIsoUtc } from '../utils/id';
import type { CreateDebtInput, UpdateDebtInput } from './debtRepository';

const DEBTS_KEY = 'myrutin_debts';

function readList(): Debt[] {
  try {
    const raw = globalThis.localStorage?.getItem(DEBTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<Debt>[];
    return parsed.map((d) => {
      const amount = d.amount ?? 0;
      const paidAmount = Math.max(0, d.paidAmount ?? 0);
      return {
        ...(d as Debt),
        paidAmount,
        isSettled: amount > 0 && paidAmount >= amount,
        history: Array.isArray(d.history) ? d.history : [],
      };
    });
  } catch {
    return [];
  }
}

function writeList(data: Debt[]): void {
  try {
    globalThis.localStorage?.setItem(DEBTS_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export const debtRepository = {
  getAll(userId: string): Debt[] {
    return readList()
      .filter((d) => d.userId === userId && !d.deletedAt)
      .sort(
        (a, b) =>
          b.debtDate.localeCompare(a.debtDate) ||
          b.createdAt.localeCompare(a.createdAt)
      );
  },

  create(input: CreateDebtInput): Debt {
    const now = nowIsoUtc();
    const rawPaid = Math.max(0, input.paidAmount ?? 0);
    const paidAmount = Math.min(input.amount, rawPaid);
    const isSettled = input.amount > 0 && paidAmount >= input.amount;

    const record: Debt = {
      id: generateId(),
      userId: input.userId,
      debtType: input.debtType,
      personName: input.personName.trim(),
      title: input.title?.trim() || null,
      amount: input.amount,
      paidAmount,
      currency: input.currency ?? 'MYR',
      debtDate: input.debtDate,
      dueDate: input.dueDate?.trim() || null,
      isSettled,
      notes: input.notes?.trim() || null,
      receiptUri: input.receiptUri ?? null,
      receiptName: input.receiptName ?? null,
      history: [],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    };

    const all = readList();
    all.push(record);
    writeList(all);
    return record;
  },

  update(id: string, input: UpdateDebtInput): void {
    const now = nowIsoUtc();
    const rawPaid = Math.max(0, input.paidAmount ?? 0);
    const paidAmount = Math.min(input.amount, rawPaid);
    const isSettled = input.amount > 0 && paidAmount >= input.amount;

    const all = readList().map((d) => {
      if (d.id !== id) return d;

      const existingHistory = Array.isArray(d.history) ? d.history : [];
      const newEntries: DebtHistoryEntry[] = [];
      const entryReceiptUri = input.historyReceiptUri ?? null;
      const entryReceiptName = input.historyReceiptName ?? null;
      const entryNote = input.historyNote?.trim() || null;

      const amountDelta = Number((input.amount - d.amount).toFixed(2));
      if (Math.abs(amountDelta) > 0.0001) {
        newEntries.push({
          id: generateId(),
          createdAt: now,
          field: 'amount',
          previousValue: d.amount,
          newValue: input.amount,
          delta: amountDelta,
          note: entryNote,
          receiptUri: entryReceiptUri,
          receiptName: entryReceiptName,
        });
      }

      const prevPaid = d.paidAmount ?? 0;
      const paidDelta = Number((paidAmount - prevPaid).toFixed(2));
      if (Math.abs(paidDelta) > 0.0001) {
        newEntries.push({
          id: generateId(),
          createdAt: now,
          field: 'payment',
          previousValue: prevPaid,
          newValue: paidAmount,
          delta: paidDelta,
          note: entryNote,
          receiptUri: entryReceiptUri,
          receiptName: entryReceiptName,
        });
      }

      if (newEntries.length === 0 && entryReceiptUri) {
        newEntries.push({
          id: generateId(),
          createdAt: now,
          field: 'payment',
          previousValue: prevPaid,
          newValue: paidAmount,
          delta: 0,
          note: entryNote,
          receiptUri: entryReceiptUri,
          receiptName: entryReceiptName,
        });
      }

      return {
        ...d,
        debtType: input.debtType,
        personName: input.personName.trim(),
        title: input.title?.trim() || null,
        amount: input.amount,
        paidAmount,
        currency: input.currency ?? d.currency,
        debtDate: input.debtDate,
        dueDate: input.dueDate?.trim() || null,
        isSettled,
        notes: input.notes?.trim() || null,
        receiptUri: input.receiptUri ?? null,
        receiptName: input.receiptName ?? null,
        history: [...newEntries, ...existingHistory],
        updatedAt: now,
        isSynced: false,
      };
    });
    writeList(all);
  },

  updateHistory(
    id: string,
    history: DebtHistoryEntry[],
    syncValues?: { amount?: number; paidAmount?: number }
  ): void {
    const now = nowIsoUtc();
    const all = readList().map((d) => {
      if (d.id !== id) return d;
      const nextAmount =
        syncValues?.amount !== undefined ? syncValues.amount : d.amount;
      const rawPaid =
        syncValues?.paidAmount !== undefined
          ? Math.max(0, syncValues.paidAmount)
          : d.paidAmount;
      const nextPaid = Math.min(nextAmount, rawPaid);
      const nextSettled = nextAmount > 0 && nextPaid >= nextAmount;
      return {
        ...d,
        amount: nextAmount,
        paidAmount: nextPaid,
        isSettled: nextSettled,
        history,
        updatedAt: now,
        isSynced: false,
      };
    });
    writeList(all);
  },

  toggleSettled(id: string): void {
    const now = nowIsoUtc();
    const all = readList().map((d) => {
      if (d.id !== id) return d;
      const nextSettled = !d.isSettled;
      return {
        ...d,
        isSettled: nextSettled,
        paidAmount: nextSettled ? d.amount : 0,
        updatedAt: now,
        isSynced: false,
      };
    });
    writeList(all);
  },

  softDelete(id: string): void {
    const now = nowIsoUtc();
    const all = readList().map((d) =>
      d.id === id ? { ...d, deletedAt: now, updatedAt: now, isSynced: false } : d
    );
    writeList(all);
  },
};
