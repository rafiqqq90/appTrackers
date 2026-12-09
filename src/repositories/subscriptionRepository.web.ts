import type { Subscription, SubscriptionStatus } from '../types/models';
import { generateId, nowIsoUtc } from '../utils/id';
import type {
  CreateSubscriptionInput,
  UpdateSubscriptionInput,
} from './subscriptionRepository';

const SUBS_KEY = 'myrutin_subscriptions';

function normalizeSub(raw: any): Subscription {
  const startDate =
    typeof raw.startDate === 'string' && raw.startDate.trim()
      ? raw.startDate.trim()
      : raw.startDate === null
      ? null
      : typeof raw.nextBillingDate === 'string' && raw.nextBillingDate.trim()
      ? raw.nextBillingDate.trim()
      : null;

  const endDate =
    typeof raw.endDate === 'string' && raw.endDate.trim()
      ? raw.endDate.trim()
      : null;

  const seriesId =
    typeof raw.seriesId === 'string' && raw.seriesId.trim()
      ? raw.seriesId.trim()
      : raw.id;

  return {
    ...raw,
    seriesId,
    startDate,
    endDate,
    nextBillingDate: startDate,
    paidCycles:
      raw.paidCycles && typeof raw.paidCycles === 'object' && !Array.isArray(raw.paidCycles)
        ? raw.paidCycles
        : {},
  };
}

function readList(): Subscription[] {
  try {
    const raw = globalThis.localStorage?.getItem(SUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as any[];
    return Array.isArray(parsed) ? parsed.map(normalizeSub) : [];
  } catch {
    return [];
  }
}

function writeList(data: Subscription[]): void {
  try {
    globalThis.localStorage?.setItem(SUBS_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export const subscriptionRepository = {
  getAll(userId: string): Subscription[] {
    return readList()
      .filter((s) => s.userId === userId && !s.deletedAt)
      .sort((a, b) => {
        const da = a.startDate ?? '9999-12-31';
        const db = b.startDate ?? '9999-12-31';
        return da.localeCompare(db) || a.createdAt.localeCompare(b.createdAt);
      });
  },

  create(input: CreateSubscriptionInput): Subscription {
    const now = nowIsoUtc();
    const id = generateId();
    const seriesId = input.seriesId?.trim() || id;
    const startDate =
      input.startDate?.trim() || input.nextBillingDate?.trim() || null;
    const endDate = input.endDate?.trim() || null;
    const status: SubscriptionStatus = input.status ?? 'active';

    const record: Subscription = {
      id,
      userId: input.userId,
      seriesId,
      serviceName: input.serviceName.trim(),
      amount: input.amount,
      currency: input.currency ?? 'MYR',
      billingCycle: input.billingCycle,
      startDate,
      endDate,
      nextBillingDate: startDate,
      alertDaysBefore: input.alertDaysBefore ?? [7, 3, 1],
      paymentMethod: input.paymentMethod?.trim() || null,
      status,
      paidCycles: input.paidCycles ?? {},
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

  update(id: string, input: UpdateSubscriptionInput): void {
    const now = nowIsoUtc();
    const startDate =
      input.startDate?.trim() || input.nextBillingDate?.trim() || null;
    const endDate = input.endDate?.trim() || null;

    const all = readList().map((s) =>
      s.id === id
        ? {
            ...s,
            seriesId:
              input.seriesId !== undefined
                ? input.seriesId?.trim() || s.id
                : s.seriesId ?? s.id,
            serviceName: input.serviceName.trim(),
            amount: input.amount,
            currency: input.currency ?? s.currency,
            billingCycle: input.billingCycle,
            startDate,
            endDate,
            nextBillingDate: startDate,
            alertDaysBefore: input.alertDaysBefore ?? s.alertDaysBefore,
            paymentMethod: input.paymentMethod?.trim() || null,
            status: input.status ?? s.status,
            paidCycles:
              input.paidCycles !== undefined ? input.paidCycles : s.paidCycles ?? {},
            updatedAt: now,
            isSynced: false,
          }
        : s
    );
    writeList(all);
  },

  softDelete(id: string): void {
    const now = nowIsoUtc();
    const all = readList().map((s) =>
      s.id === id ? { ...s, deletedAt: now, updatedAt: now, isSynced: false } : s
    );
    writeList(all);
  },
};
