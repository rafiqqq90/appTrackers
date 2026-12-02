import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { incomes } from '../db/schema';
import type { Income } from '../types/models';
import { generateId, nowIsoUtc } from '../utils/id';

function mapIncomeRow(row: typeof incomes.$inferSelect): Income {
  return {
    id: row.id,
    userId: row.user_id,
    sourceName: row.source_name,
    amount: row.amount,
    currency: row.currency,
    category: row.category,
    incomeDate: row.income_date,
    notes: row.notes ?? null,
    receiptUri: row.receipt_uri ?? null,
    receiptName: row.receipt_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    isSynced: row.is_synced === 1,
  };
}

export interface CreateIncomeInput {
  userId: string;
  sourceName: string;
  amount: number;
  currency?: string;
  category: string;
  incomeDate: string;
  notes?: string | null;
  receiptUri?: string | null;
  receiptName?: string | null;
}

export interface UpdateIncomeInput {
  sourceName: string;
  amount: number;
  currency?: string;
  category: string;
  incomeDate: string;
  notes?: string | null;
  receiptUri?: string | null;
  receiptName?: string | null;
}

export const incomeRepository = {
  getAll(userId: string): Income[] {
    const rows = db
      .select()
      .from(incomes)
      .where(and(eq(incomes.user_id, userId), isNull(incomes.deleted_at)))
      .orderBy(desc(incomes.income_date), desc(incomes.created_at))
      .all();

    return rows.map(mapIncomeRow);
  },

  create(input: CreateIncomeInput): Income {
    const now = nowIsoUtc();
    const id = generateId();
    const currency = input.currency ?? 'MYR';
    const notes = input.notes?.trim() || null;
    const receiptUri = input.receiptUri ?? null;
    const receiptName = input.receiptName ?? null;

    db.insert(incomes)
      .values({
        id,
        user_id: input.userId,
        source_name: input.sourceName.trim(),
        amount: input.amount,
        currency,
        category: input.category.trim() || 'Gaji',
        income_date: input.incomeDate,
        notes,
        receipt_uri: receiptUri,
        receipt_name: receiptName,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        is_synced: 0,
      })
      .run();

    return {
      id,
      userId: input.userId,
      sourceName: input.sourceName.trim(),
      amount: input.amount,
      currency,
      category: input.category.trim() || 'Gaji',
      incomeDate: input.incomeDate,
      notes,
      receiptUri,
      receiptName,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    };
  },

  update(id: string, input: UpdateIncomeInput): void {
    const now = nowIsoUtc();
    db.update(incomes)
      .set({
        source_name: input.sourceName.trim(),
        amount: input.amount,
        currency: input.currency ?? 'MYR',
        category: input.category.trim() || 'Gaji',
        income_date: input.incomeDate,
        notes: input.notes?.trim() || null,
        receipt_uri: input.receiptUri ?? null,
        receipt_name: input.receiptName ?? null,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(incomes.id, id))
      .run();
  },

  softDelete(id: string): void {
    const now = nowIsoUtc();
    db.update(incomes)
      .set({
        deleted_at: now,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(incomes.id, id))
      .run();
  },
};
