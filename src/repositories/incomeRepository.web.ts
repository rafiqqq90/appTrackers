import type { Income } from '../types/models';
import { generateId, nowIsoUtc } from '../utils/id';
import type {
  CreateIncomeInput,
  UpdateIncomeInput,
} from './incomeRepository';

const STORAGE_KEY = 'myrutin_incomes';

function readList(): Income[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Income[]) : [];
  } catch {
    return [];
  }
}

function writeList(data: Income[]): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export const incomeRepository = {
  getAll(userId: string): Income[] {
    return readList()
      .filter((i) => i.userId === userId && !i.deletedAt)
      .sort(
        (a, b) =>
          b.incomeDate.localeCompare(a.incomeDate) ||
          b.createdAt.localeCompare(a.createdAt)
      );
  },

  create(input: CreateIncomeInput): Income {
    const now = nowIsoUtc();
    const record: Income = {
      id: generateId(),
      userId: input.userId,
      sourceName: input.sourceName.trim(),
      amount: input.amount,
      currency: input.currency ?? 'MYR',
      category: input.category.trim() || 'Gaji',
      incomeDate: input.incomeDate,
      notes: input.notes?.trim() || null,
      receiptUri: input.receiptUri ?? null,
      receiptName: input.receiptName ?? null,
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

  update(id: string, input: UpdateIncomeInput): void {
    const now = nowIsoUtc();
    const all = readList().map((i) =>
      i.id === id
        ? {
            ...i,
            sourceName: input.sourceName.trim(),
            amount: input.amount,
            currency: input.currency ?? 'MYR',
            category: input.category.trim() || 'Gaji',
            incomeDate: input.incomeDate,
            notes: input.notes?.trim() || null,
            receiptUri: input.receiptUri ?? null,
            receiptName: input.receiptName ?? null,
            updatedAt: now,
            isSynced: false,
          }
        : i
    );
    writeList(all);
  },

  softDelete(id: string): void {
    const now = nowIsoUtc();
    const all = readList().map((i) =>
      i.id === id
        ? { ...i, deletedAt: now, updatedAt: now, isSynced: false }
        : i
    );
    writeList(all);
  },
};
