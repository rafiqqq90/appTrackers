import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { debts } from '../db/schema';
import type { Debt, DebtHistoryEntry, DebtType } from '../types/models';
import { generateId, nowIsoUtc } from '../utils/id';

function parseHistory(raw: string | null | undefined): DebtHistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DebtHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function mapDebtRow(row: typeof debts.$inferSelect): Debt {
  const paidAmount = Math.max(0, row.paid_amount ?? 0);
  const isSettled = row.amount > 0 && paidAmount >= row.amount;
  return {
    id: row.id,
    userId: row.user_id,
    debtType: (row.debt_type === 'given' ? 'given' : 'taken') as DebtType,
    personName: row.person_name,
    title: row.title ?? null,
    amount: row.amount,
    paidAmount,
    currency: row.currency,
    debtDate: row.debt_date,
    dueDate: row.due_date ?? null,
    isSettled,
    notes: row.notes ?? null,
    receiptUri: row.receipt_uri ?? null,
    receiptName: row.receipt_name ?? null,
    history: parseHistory(row.history),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    isSynced: row.is_synced === 1,
  };
}

export interface CreateDebtInput {
  userId: string;
  debtType: DebtType;
  personName: string;
  title?: string | null;
  amount: number;
  paidAmount?: number;
  currency?: string;
  debtDate: string;
  dueDate?: string | null;
  notes?: string | null;
  receiptUri?: string | null;
  receiptName?: string | null;
  historyReceiptUri?: string | null;
  historyReceiptName?: string | null;
  historyNote?: string | null;
}

export interface UpdateDebtInput {
  debtType: DebtType;
  personName: string;
  title?: string | null;
  amount: number;
  paidAmount?: number;
  currency?: string;
  debtDate: string;
  dueDate?: string | null;
  notes?: string | null;
  receiptUri?: string | null;
  receiptName?: string | null;
  historyReceiptUri?: string | null;
  historyReceiptName?: string | null;
  historyNote?: string | null;
}

export const debtRepository = {
  getAll(userId: string): Debt[] {
    const rows = db
      .select()
      .from(debts)
      .where(and(eq(debts.user_id, userId), isNull(debts.deleted_at)))
      .orderBy(desc(debts.debt_date), desc(debts.created_at))
      .all();

    return rows.map(mapDebtRow);
  },

  create(input: CreateDebtInput): Debt {
    const now = nowIsoUtc();
    const id = generateId();
    const currency = input.currency ?? 'MYR';
    const rawPaid = Math.max(0, input.paidAmount ?? 0);
    const paidAmount = Math.min(input.amount, rawPaid);
    const isSettled = input.amount > 0 && paidAmount >= input.amount;
    const history: DebtHistoryEntry[] = [];

    db.insert(debts)
      .values({
        id,
        user_id: input.userId,
        debt_type: input.debtType,
        person_name: input.personName.trim(),
        title: input.title?.trim() || null,
        amount: input.amount,
        paid_amount: paidAmount,
        currency,
        debt_date: input.debtDate,
        due_date: input.dueDate?.trim() || null,
        is_settled: isSettled ? 1 : 0,
        notes: input.notes?.trim() || null,
        receipt_uri: input.receiptUri ?? null,
        receipt_name: input.receiptName ?? null,
        history: JSON.stringify(history),
        created_at: now,
        updated_at: now,
        deleted_at: null,
        is_synced: 0,
      })
      .run();

    return {
      id,
      userId: input.userId,
      debtType: input.debtType,
      personName: input.personName.trim(),
      title: input.title?.trim() || null,
      amount: input.amount,
      paidAmount,
      currency,
      debtDate: input.debtDate,
      dueDate: input.dueDate?.trim() || null,
      isSettled,
      notes: input.notes?.trim() || null,
      receiptUri: input.receiptUri ?? null,
      receiptName: input.receiptName ?? null,
      history,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    };
  },

  update(id: string, input: UpdateDebtInput): void {
    const now = nowIsoUtc();
    const existing = db.select().from(debts).where(eq(debts.id, id)).get();
    const rawPaid = Math.max(0, input.paidAmount ?? 0);
    const paidAmount = Math.min(input.amount, rawPaid);
    const isSettled = input.amount > 0 && paidAmount >= input.amount;

    const existingHistory = existing ? parseHistory(existing.history) : [];
    const newEntries: DebtHistoryEntry[] = [];

    if (existing) {
      const entryReceiptUri = input.historyReceiptUri ?? null;
      const entryReceiptName = input.historyReceiptName ?? null;
      const entryNote = input.historyNote?.trim() || null;

      const amountDelta = Number((input.amount - existing.amount).toFixed(2));
      if (Math.abs(amountDelta) > 0.0001) {
        newEntries.push({
          id: generateId(),
          createdAt: now,
          field: 'amount',
          previousValue: existing.amount,
          newValue: input.amount,
          delta: amountDelta,
          note: entryNote,
          receiptUri: entryReceiptUri,
          receiptName: entryReceiptName,
        });
      }

      const prevPaid = existing.paid_amount ?? 0;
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
    }

    const nextHistory = [...newEntries, ...existingHistory];

    db.update(debts)
      .set({
        debt_type: input.debtType,
        person_name: input.personName.trim(),
        title: input.title?.trim() || null,
        amount: input.amount,
        paid_amount: paidAmount,
        currency: input.currency ?? 'MYR',
        debt_date: input.debtDate,
        due_date: input.dueDate?.trim() || null,
        is_settled: isSettled ? 1 : 0,
        notes: input.notes?.trim() || null,
        receipt_uri: input.receiptUri ?? null,
        receipt_name: input.receiptName ?? null,
        history: JSON.stringify(nextHistory),
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(debts.id, id))
      .run();
  },

  updateHistory(
    id: string,
    history: DebtHistoryEntry[],
    syncValues?: { amount?: number; paidAmount?: number }
  ): void {
    const now = nowIsoUtc();
    const existing = db.select().from(debts).where(eq(debts.id, id)).get();
    const nextAmount =
      syncValues?.amount !== undefined ? syncValues.amount : existing?.amount ?? 0;
    const rawPaid =
      syncValues?.paidAmount !== undefined
        ? Math.max(0, syncValues.paidAmount)
        : existing?.paid_amount ?? 0;
    const nextPaid = Math.min(nextAmount, rawPaid);
    const nextSettled = nextAmount > 0 && nextPaid >= nextAmount;

    db.update(debts)
      .set({
        history: JSON.stringify(history),
        ...(syncValues
          ? {
              amount: nextAmount,
              paid_amount: nextPaid,
              is_settled: nextSettled ? 1 : 0,
            }
          : {}),
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(debts.id, id))
      .run();
  },

  toggleSettled(id: string): void {
    const existing = db.select().from(debts).where(eq(debts.id, id)).get();
    if (!existing) return;
    const nextSettled = existing.is_settled === 1 ? 0 : 1;
    const nextPaid = nextSettled === 1 ? existing.amount : 0;
    const now = nowIsoUtc();

    db.update(debts)
      .set({
        is_settled: nextSettled,
        paid_amount: nextPaid,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(debts.id, id))
      .run();
  },

  softDelete(id: string): void {
    const now = nowIsoUtc();
    db.update(debts)
      .set({
        deleted_at: now,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(debts.id, id))
      .run();
  },
};
