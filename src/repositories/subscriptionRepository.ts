import { and, asc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { subscriptions } from '../db/schema';
import type {
  BillingCycle,
  Subscription,
  SubscriptionCyclePayment,
  SubscriptionStatus,
} from '../types/models';
import { generateId, nowIsoUtc } from '../utils/id';

function mapSubscriptionRow(
  row: typeof subscriptions.$inferSelect
): Subscription {
  let alertDaysBefore: number[] = [7, 3, 1];
  try {
    const parsed = JSON.parse(row.alert_days_before);
    if (Array.isArray(parsed)) alertDaysBefore = parsed;
  } catch {
    alertDaysBefore = [7, 3, 1];
  }

  const resolvedStart =
    row.start_date && row.start_date.trim()
      ? row.start_date.trim()
      : row.next_billing_date && row.next_billing_date.trim()
      ? row.next_billing_date.trim()
      : null;

  const resolvedEnd =
    row.end_date && row.end_date.trim() ? row.end_date.trim() : null;

  const resolvedSeriesId =
    row.series_id && row.series_id.trim() ? row.series_id.trim() : row.id;

  let paidCycles: Record<string, SubscriptionCyclePayment> = {};
  try {
    const parsed = JSON.parse(row.paid_cycles || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      paidCycles = parsed;
    }
  } catch {
    paidCycles = {};
  }

  return {
    id: row.id,
    userId: row.user_id,
    seriesId: resolvedSeriesId,
    serviceName: row.service_name,
    amount: row.amount,
    currency: row.currency,
    billingCycle: row.billing_cycle as BillingCycle,
    startDate: resolvedStart,
    endDate: resolvedEnd,
    nextBillingDate: resolvedStart,
    alertDaysBefore,
    paymentMethod: row.payment_method,
    status: row.status as SubscriptionStatus,
    paidCycles,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    isSynced: row.is_synced === 1,
  };
}

export interface CreateSubscriptionInput {
  userId: string;
  seriesId?: string | null;
  serviceName: string;
  amount: number;
  currency?: string;
  billingCycle: BillingCycle;
  startDate?: string | null;
  endDate?: string | null;
  nextBillingDate?: string | null;
  alertDaysBefore?: number[];
  paymentMethod?: string | null;
  status?: SubscriptionStatus;
  paidCycles?: Record<string, SubscriptionCyclePayment>;
}

export interface UpdateSubscriptionInput {
  seriesId?: string | null;
  serviceName: string;
  amount: number;
  currency?: string;
  billingCycle: BillingCycle;
  startDate?: string | null;
  endDate?: string | null;
  nextBillingDate?: string | null;
  alertDaysBefore?: number[];
  paymentMethod?: string | null;
  status?: SubscriptionStatus;
  paidCycles?: Record<string, SubscriptionCyclePayment>;
}

export const subscriptionRepository = {
  getAll(userId: string): Subscription[] {
    const rows = db
      .select()
      .from(subscriptions)
      .where(
        and(eq(subscriptions.user_id, userId), isNull(subscriptions.deleted_at))
      )
      .orderBy(asc(subscriptions.created_at))
      .all();

    return rows.map(mapSubscriptionRow);
  },

  create(input: CreateSubscriptionInput): Subscription {
    const now = nowIsoUtc();
    const id = generateId();
    const seriesId = input.seriesId?.trim() || id;
    const alertDays = input.alertDaysBefore ?? [7, 3, 1];
    const currency = input.currency ?? 'MYR';
    const startDate = input.startDate?.trim() || input.nextBillingDate?.trim() || null;
    const endDate = input.endDate?.trim() || null;
    const status: SubscriptionStatus = input.status ?? 'active';

    db.insert(subscriptions)
      .values({
        id,
        user_id: input.userId,
        series_id: seriesId,
        service_name: input.serviceName.trim(),
        amount: input.amount,
        currency,
        billing_cycle: input.billingCycle,
        next_billing_date: startDate ?? '',
        start_date: startDate,
        end_date: endDate,
        alert_days_before: JSON.stringify(alertDays),
        payment_method: input.paymentMethod?.trim() || null,
        status,
        paid_cycles: JSON.stringify(input.paidCycles ?? {}),
        created_at: now,
        updated_at: now,
        deleted_at: null,
        is_synced: 0,
      })
      .run();

    return {
      id,
      userId: input.userId,
      seriesId,
      serviceName: input.serviceName.trim(),
      amount: input.amount,
      currency,
      billingCycle: input.billingCycle,
      startDate,
      endDate,
      nextBillingDate: startDate,
      alertDaysBefore: alertDays,
      paymentMethod: input.paymentMethod?.trim() || null,
      status,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      isSynced: false,
    };
  },

  update(id: string, input: UpdateSubscriptionInput): void {
    const now = nowIsoUtc();
    const startDate = input.startDate?.trim() || input.nextBillingDate?.trim() || null;
    const endDate = input.endDate?.trim() || null;

    db.update(subscriptions)
      .set({
        ...(input.seriesId !== undefined
          ? { series_id: input.seriesId?.trim() || id }
          : {}),
        service_name: input.serviceName.trim(),
        amount: input.amount,
        currency: input.currency ?? 'MYR',
        billing_cycle: input.billingCycle,
        next_billing_date: startDate ?? '',
        start_date: startDate,
        end_date: endDate,
        alert_days_before: JSON.stringify(input.alertDaysBefore ?? [7, 3, 1]),
        payment_method: input.paymentMethod?.trim() || null,
        status: input.status ?? 'active',
        ...(input.paidCycles !== undefined
          ? { paid_cycles: JSON.stringify(input.paidCycles) }
          : {}),
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(subscriptions.id, id))
      .run();
  },

  softDelete(id: string): void {
    const now = nowIsoUtc();
    db.update(subscriptions)
      .set({
        deleted_at: now,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(subscriptions.id, id))
      .run();
  },
};
