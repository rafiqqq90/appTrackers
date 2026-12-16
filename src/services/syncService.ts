import type { RealtimeChannel } from '@supabase/supabase-js';
import { syncMetadataRepository } from '../repositories/syncMetadataRepository';
import { nowIsoUtc } from '../utils/id';
import { localSyncAdapter, type SyncTableKey } from './localSyncAdapter';
import { getSupabaseClient } from './supabaseClient';

export interface SyncResult {
  pushedCount: number;
  pulledCount: number;
  syncedAt: string;
  errors: string[];
}

export interface DeltaSyncOptions {
  forceFullPull?: boolean;
}

let inFlightSyncPromise: Promise<SyncResult> | null = null;
let inFlightForceFullPull = false;

const SYNC_TABLES: SyncTableKey[] = [
  'task_folders',
  'tasks',
  'task_completions',
  'subscriptions',
  'expenses',
  'incomes',
  'debts',
  'diary_entries',
];

function mapModelToRemoteRow(table: SyncTableKey, item: any, userId: string): Record<string, any> {
  switch (table) {
    case 'task_folders':
      return {
        id: item.id,
        user_id: userId,
        parent_id: item.parentId ?? null,
        name: item.name,
        sort_order: item.sortOrder ?? 0,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'tasks':
      return {
        id: item.id,
        user_id: userId,
        folder_id: item.folderId ?? null,
        title: item.title,
        description: item.description ?? null,
        recurrence_type: item.recurrenceType ?? 'once',
        days_of_week: Array.isArray(item.daysOfWeek) ? item.daysOfWeek : [],
        start_time: item.startTime ?? null,
        end_time: item.endTime ?? null,
        remind_before_mins: item.remindBeforeMins ?? 0,
        is_active: item.isActive !== false,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'task_completions':
      return {
        id: item.id,
        user_id: userId,
        task_id: item.taskId,
        scheduled_date: item.scheduledDate,
        status: item.status ?? 'completed',
        completed_at: item.completedAt ?? null,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'subscriptions':
      return {
        id: item.id,
        user_id: userId,
        series_id: item.seriesId ?? item.id,
        service_name: item.serviceName,
        amount: item.amount,
        currency: item.currency ?? 'MYR',
        billing_cycle: item.billingCycle ?? 'monthly',
        next_billing_date: item.nextBillingDate ?? null,
        start_date: item.startDate ?? null,
        end_date: item.endDate ?? null,
        alert_days_before: Array.isArray(item.alertDaysBefore) ? item.alertDaysBefore : [7, 3, 1],
        payment_method: item.paymentMethod ?? null,
        status: item.status ?? 'active',
        paid_cycles:
          item.paidCycles && typeof item.paidCycles === 'object' ? item.paidCycles : {},
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'expenses':
      return {
        id: item.id,
        user_id: userId,
        item_name: item.itemName,
        amount: item.amount,
        currency: item.currency ?? 'MYR',
        category: item.category ?? 'Lain-lain',
        expense_date: item.expenseDate,
        is_paid: item.isPaid !== false,
        due_date: item.dueDate ?? null,
        due_time: item.dueTime ?? null,
        receipt_uri: item.receiptUri ?? null,
        receipt_name: item.receiptName ?? null,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'incomes':
      return {
        id: item.id,
        user_id: userId,
        source_name: item.sourceName,
        amount: item.amount,
        currency: item.currency ?? 'MYR',
        category: item.category ?? 'Gaji',
        income_date: item.incomeDate,
        notes: item.notes ?? null,
        receipt_uri: item.receiptUri ?? null,
        receipt_name: item.receiptName ?? null,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'debts':
      return {
        id: item.id,
        user_id: userId,
        debt_type: item.debtType ?? 'taken',
        person_name: item.personName,
        title: item.title ?? null,
        amount: item.amount,
        paid_amount: item.paidAmount ?? 0,
        currency: item.currency ?? 'MYR',
        debt_date: item.debtDate,
        due_date: item.dueDate ?? null,
        is_settled: Boolean(item.isSettled),
        notes: item.notes ?? null,
        receipt_uri: item.receiptUri ?? null,
        receipt_name: item.receiptName ?? null,
        history: Array.isArray(item.history) ? item.history : [],
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
    case 'diary_entries':
      return {
        id: item.id,
        user_id: userId,
        entry_date: item.entryDate,
        title: item.title ?? '',
        content: item.content ?? '',
        mood: item.mood ?? null,
        tags: Array.isArray(item.tags) ? item.tags : [],
        created_at: item.createdAt,
        updated_at: item.updatedAt,
        deleted_at: item.deletedAt ?? null,
      };
  }
}

/**
 * Offline-First Delta Sync + Realtime Sync powered by Supabase PostgreSQL.
 * Safely no-ops when Supabase is not configured or user is signed out.
 */
export const syncService = {
  async runDeltaSync(userId?: string, options?: DeltaSyncOptions): Promise<SyncResult> {
    if (options?.forceFullPull) {
      inFlightForceFullPull = true;
    }
    if (inFlightSyncPromise) {
      return inFlightSyncPromise;
    }

    const execute = async (): Promise<SyncResult> => {
      const forceFullPull = Boolean(options?.forceFullPull || inFlightForceFullPull);
      inFlightForceFullPull = false;

      const syncedAt = nowIsoUtc();
      const supabase = getSupabaseClient();

      if (!supabase || !userId) {
        syncMetadataRepository.set('last_synced_at', syncedAt);
        return { pushedCount: 0, pulledCount: 0, syncedAt, errors: [] };
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const authUserId = sessionData.session?.user?.id;
      if (!authUserId || authUserId !== userId) {
        syncMetadataRepository.set('last_synced_at', syncedAt);
        return { pushedCount: 0, pulledCount: 0, syncedAt, errors: [] };
      }

      let pushedCount = 0;
      let pulledCount = 0;
      const errors: string[] = [];

      // 1. PUSH local unsynced rows in dependency order
      const unsynced = localSyncAdapter.getUnsyncedBundle(authUserId);
      for (const table of SYNC_TABLES) {
        const items = unsynced[table];
        if (!items || items.length === 0) continue;

        const rows = items.map((item) => mapModelToRemoteRow(table, item, authUserId));
        const { error } = await supabase.from(table).upsert(rows, { onConflict: 'id' });
        if (error) {
          errors.push(`${table} push: ${error.message}`);
        } else {
          localSyncAdapter.markSynced(
            table,
            items.map((i) => i.id)
          );
          pushedCount += items.length;
        }
      }

      // 2. PULL remote changes updated since last pull for this user
      const pullMetaKey = `supabase_last_pull_${authUserId}`;
      const lastPulledAt = forceFullPull ? null : syncMetadataRepository.get(pullMetaKey);
      const overlapIso = lastPulledAt
        ? new Date(Math.max(0, Date.parse(lastPulledAt) - 60_000)).toISOString()
        : null;
      let hasPullError = false;

      for (const table of SYNC_TABLES) {
        let query = supabase.from(table).select('*').eq('user_id', authUserId);
        if (overlapIso) {
          query = query.gte('updated_at', overlapIso);
        }
        const { data, error } = await query;
        if (error) {
          hasPullError = true;
          errors.push(`${table} pull: ${error.message}`);
        } else if (Array.isArray(data)) {
          for (const row of data) {
            if (localSyncAdapter.mergeRemoteRow(table, row)) {
              pulledCount += 1;
            }
          }
        }
      }

      if (!hasPullError) {
        syncMetadataRepository.set(pullMetaKey, syncedAt);
      }
      syncMetadataRepository.set('last_synced_at', syncedAt);

      return {
        pushedCount,
        pulledCount,
        syncedAt,
        errors,
      };
    };

    inFlightSyncPromise = execute().finally(() => {
      inFlightSyncPromise = null;
    });
    return inFlightSyncPromise;
  },

  /**
   * Subscribes to Supabase Realtime postgres_changes for instant multi-device sync (<1s).
   */
  subscribeRealtime(userId: string, onRemoteChange: () => void): () => void {
    const supabase = getSupabaseClient();
    if (!supabase || !userId) return () => {};

    const channel: RealtimeChannel = supabase.channel(`bolehboss-sync-${userId}`);

    for (const table of SYNC_TABLES) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          if (row && localSyncAdapter.mergeRemoteRow(table, row)) {
            onRemoteChange();
          }
        }
      );
    }

    channel.subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  },
};
