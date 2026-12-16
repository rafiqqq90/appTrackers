import type {
  FriendUserSummary,
  FriendshipRecord,
  ModuleSharePermissions,
  SharedSpace,
  SharedSpaceItem,
  SharedSpaceItemType,
  SharedSpaceMember,
} from '../types/models';
import { generateId, getLocalDateString, nowIsoUtc } from '../utils/id';
import { getSupabaseClient } from './supabaseClient';

const DEFAULT_SHARES: ModuleSharePermissions = {
  tasks: false,
  finance: false,
  notes: false,
};

function normalizeShares(raw: any): ModuleSharePermissions {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SHARES };
  return {
    tasks: Boolean(raw.tasks),
    finance: Boolean(raw.finance),
    notes: Boolean(raw.notes),
  };
}

function mapUserSummary(row: any): FriendUserSummary {
  return {
    id: row.id,
    email: row.email ?? null,
    fullName: row.full_name ?? null,
    avatarUrl: row.avatar_url ?? null,
    paid: typeof row.paid === 'string' && row.paid.trim() ? row.paid : 'free',
  };
}

export interface FriendStalkedData {
  tasks: {
    id: string;
    title: string;
    description: string | null;
    recurrenceType: string;
    startTime: string | null;
    endTime: string | null;
  }[];
  expenses: {
    id: string;
    itemName: string;
    amount: number;
    category: string;
    expenseDate: string;
  }[];
  incomes: {
    id: string;
    sourceName: string;
    amount: number;
    category: string;
    incomeDate: string;
  }[];
  subscriptions: {
    id: string;
    serviceName: string;
    amount: number;
    billingCycle: string;
    status: string;
  }[];
  notes: {
    id: string;
    title: string;
    content: string;
    entryDate: string;
  }[];
}

export const friendsService = {
  async listFriendships(currentUserId: string): Promise<FriendshipRecord[]> {
    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return [];

    const { data, error } = await supabase
      .from('friendships')
      .select('*')
      .or(`requester_id.eq.${currentUserId},addressee_id.eq.${currentUserId}`)
      .neq('status', 'declined')
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    const rows = Array.isArray(data) ? data : [];
    if (rows.length === 0) return [];

    const otherIds = Array.from(
      new Set(
        rows.map((r) =>
          r.requester_id === currentUserId ? r.addressee_id : r.requester_id
        )
      )
    );

    const { data: usersData } = await supabase
      .from('users')
      .select('id, email, full_name, avatar_url, paid')
      .in('id', otherIds);

    const userMap = new Map<string, FriendUserSummary>();
    for (const u of usersData ?? []) {
      userMap.set(u.id, mapUserSummary(u));
    }

    return rows.map((r) => {
      const isOutgoing = r.requester_id === currentUserId;
      const otherId = isOutgoing ? r.addressee_id : r.requester_id;
      const requesterShares = normalizeShares(r.requester_shares);
      const addresseeShares = normalizeShares(r.addressee_shares);
      return {
        id: r.id,
        requesterId: r.requester_id,
        addresseeId: r.addressee_id,
        status: r.status,
        requesterShares,
        addresseeShares,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        friend: userMap.get(otherId) ?? {
          id: otherId,
          email: null,
          fullName: null,
          avatarUrl: null,
          paid: 'free',
        },
        isOutgoing,
        myShares: isOutgoing ? requesterShares : addresseeShares,
        theirShares: isOutgoing ? addresseeShares : requesterShares,
      };
    });
  },

  async sendFriendRequestByEmail(
    currentUserId: string,
    email: string,
    initialShares?: ModuleSharePermissions
  ): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) throw new Error('Please enter an email address.');

    const { data: targetUser, error: lookupError } = await supabase
      .from('users')
      .select('id, email')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (!targetUser) {
      throw new Error('No registered user found with that email.');
    }
    if (targetUser.id === currentUserId) {
      throw new Error('You cannot add yourself as a friend.');
    }

    const { data: existing } = await supabase
      .from('friendships')
      .select('id, status, requester_id')
      .or(
        `and(requester_id.eq.${currentUserId},addressee_id.eq.${targetUser.id}),and(requester_id.eq.${targetUser.id},addressee_id.eq.${currentUserId})`
      )
      .maybeSingle();

    const now = nowIsoUtc();
    if (existing) {
      if (existing.status === 'accepted') {
        throw new Error('You are already friends with this user.');
      }
      if (existing.status === 'pending') {
        throw new Error('A friend request already exists with this user.');
      }
      const { error: reviveError } = await supabase
        .from('friendships')
        .update({
          requester_id: currentUserId,
          addressee_id: targetUser.id,
          status: 'pending',
          requester_shares: initialShares ?? DEFAULT_SHARES,
          updated_at: now,
        })
        .eq('id', existing.id);
      if (reviveError) throw new Error(reviveError.message);
      return;
    }

    const { error: insertError } = await supabase.from('friendships').insert({
      id: generateId(),
      requester_id: currentUserId,
      addressee_id: targetUser.id,
      status: 'pending',
      requester_shares: initialShares ?? DEFAULT_SHARES,
      addressee_shares: DEFAULT_SHARES,
      created_at: now,
      updated_at: now,
    });
    if (insertError) throw new Error(insertError.message);
  },

  async respondToFriendRequest(
    friendshipId: string,
    decision: 'accepted' | 'declined'
  ): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    if (decision === 'declined') {
      const { error } = await supabase
        .from('friendships')
        .delete()
        .eq('id', friendshipId);
      if (error) throw new Error(error.message);
      return;
    }

    const { error } = await supabase
      .from('friendships')
      .update({
        status: 'accepted',
        updated_at: nowIsoUtc(),
      })
      .eq('id', friendshipId);
    if (error) throw new Error(error.message);
  },

  async removeFriendship(friendshipId: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');
    const { error } = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId);
    if (error) throw new Error(error.message);
  },

  async updateMySharePermissions(
    friendship: FriendshipRecord,
    shares: ModuleSharePermissions
  ): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    const field = friendship.isOutgoing ? 'requester_shares' : 'addressee_shares';
    const { error } = await supabase
      .from('friendships')
      .update({
        [field]: shares,
        updated_at: nowIsoUtc(),
      })
      .eq('id', friendship.id);
    if (error) throw new Error(error.message);
  },

  async fetchFriendStalkedData(
    friendUserId: string,
    allowed: ModuleSharePermissions
  ): Promise<FriendStalkedData> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    const result: FriendStalkedData = {
      tasks: [],
      expenses: [],
      incomes: [],
      subscriptions: [],
      notes: [],
    };

    const promises: Promise<void>[] = [];

    if (allowed.tasks) {
      promises.push(
        (async () => {
          const { data } = await supabase
            .from('tasks')
            .select('id, title, description, recurrence_type, start_time, end_time')
            .eq('user_id', friendUserId)
            .is('deleted_at', null)
            .order('updated_at', { ascending: false })
            .limit(80);
          result.tasks = (data ?? []).map((r: any) => ({
            id: r.id,
            title: r.title,
            description: r.description ?? null,
            recurrenceType: r.recurrence_type ?? 'once',
            startTime: r.start_time ?? null,
            endTime: r.end_time ?? null,
          }));
        })()
      );
    }

    if (allowed.finance) {
      promises.push(
        (async () => {
          const [expRes, incRes, subRes] = await Promise.all([
            supabase
              .from('expenses')
              .select('id, item_name, amount, category, expense_date')
              .eq('user_id', friendUserId)
              .is('deleted_at', null)
              .order('expense_date', { ascending: false })
              .limit(60),
            supabase
              .from('incomes')
              .select('id, source_name, amount, category, income_date')
              .eq('user_id', friendUserId)
              .is('deleted_at', null)
              .order('income_date', { ascending: false })
              .limit(60),
            supabase
              .from('subscriptions')
              .select('id, service_name, amount, billing_cycle, status')
              .eq('user_id', friendUserId)
              .is('deleted_at', null)
              .limit(60),
          ]);
          result.expenses = (expRes.data ?? []).map((r: any) => ({
            id: r.id,
            itemName: r.item_name,
            amount: Number(r.amount ?? 0),
            category: r.category ?? 'Other',
            expenseDate: r.expense_date,
          }));
          result.incomes = (incRes.data ?? []).map((r: any) => ({
            id: r.id,
            sourceName: r.source_name,
            amount: Number(r.amount ?? 0),
            category: r.category ?? 'Other',
            incomeDate: r.income_date,
          }));
          result.subscriptions = (subRes.data ?? []).map((r: any) => ({
            id: r.id,
            serviceName: r.service_name,
            amount: Number(r.amount ?? 0),
            billingCycle: r.billing_cycle ?? 'monthly',
            status: r.status ?? 'active',
          }));
        })()
      );
    }

    if (allowed.notes) {
      promises.push(
        (async () => {
          const { data } = await supabase
            .from('diary_entries')
            .select('id, title, content, entry_date')
            .eq('user_id', friendUserId)
            .is('deleted_at', null)
            .order('entry_date', { ascending: false })
            .limit(60);
          result.notes = (data ?? []).map((r: any) => ({
            id: r.id,
            title: r.title ?? '',
            content: r.content ?? '',
            entryDate: r.entry_date,
          }));
        })()
      );
    }

    await Promise.all(promises);
    return result;
  },

  // ==================== SHARED SPACES (UP TO 5 MEMBERS) ====================

  async listSharedSpaces(currentUserId: string): Promise<SharedSpace[]> {
    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return [];

    const { data: spacesData, error: spacesErr } = await supabase
      .from('shared_spaces')
      .select('*')
      .order('updated_at', { ascending: false });

    if (spacesErr) throw new Error(spacesErr.message);
    const spaceRows = Array.isArray(spacesData) ? spacesData : [];
    if (spaceRows.length === 0) return [];

    const spaceIds = spaceRows.map((s) => s.id);
    const { data: membersData } = await supabase
      .from('shared_space_members')
      .select('*')
      .in('space_id', spaceIds);

    const memberRows = Array.isArray(membersData) ? membersData : [];
    const userIds = Array.from(new Set(memberRows.map((m) => m.user_id)));

    const userMap = new Map<string, FriendUserSummary>();
    if (userIds.length > 0) {
      const { data: usersData } = await supabase
        .from('users')
        .select('id, email, full_name, avatar_url, paid')
        .in('id', userIds);
      for (const u of usersData ?? []) {
        userMap.set(u.id, mapUserSummary(u));
      }
    }

    return spaceRows.map((s) => {
      const members: SharedSpaceMember[] = memberRows
        .filter((m) => m.space_id === s.id)
        .map((m) => ({
          id: m.id,
          spaceId: m.space_id,
          userId: m.user_id,
          role: m.role === 'owner' ? 'owner' : 'member',
          joinedAt: m.joined_at,
          user: userMap.get(m.user_id),
        }));
      return {
        id: s.id,
        name: s.name,
        ownerId: s.owner_id,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
        members,
      };
    });
  },

  async createSharedSpace(
    ownerId: string,
    name: string,
    memberIds: string[]
  ): Promise<SharedSpace> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    const cleanName = name.trim();
    if (!cleanName) throw new Error('Please enter a group name.');

    const uniqueMembers = Array.from(
      new Set([ownerId, ...memberIds.filter((id) => id && id !== ownerId)])
    );
    if (uniqueMembers.length > 5) {
      throw new Error('Maximum 5 members allowed per shared space.');
    }

    const now = nowIsoUtc();
    const spaceId = generateId();

    const { error: spaceErr } = await supabase.from('shared_spaces').insert({
      id: spaceId,
      name: cleanName,
      owner_id: ownerId,
      created_at: now,
      updated_at: now,
    });
    if (spaceErr) throw new Error(spaceErr.message);

    const memberPayloads = uniqueMembers.map((uid) => ({
      id: generateId(),
      space_id: spaceId,
      user_id: uid,
      role: uid === ownerId ? 'owner' : 'member',
      joined_at: now,
    }));

    const { error: memErr } = await supabase
      .from('shared_space_members')
      .insert(memberPayloads);
    if (memErr) throw new Error(memErr.message);

    const spaces = await friendsService.listSharedSpaces(ownerId);
    const created = spaces.find((s) => s.id === spaceId);
    if (!created) throw new Error('Created group could not be loaded.');
    return created;
  },

  async addMemberToSpace(spaceId: string, userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    const { count } = await supabase
      .from('shared_space_members')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId);

    if ((count ?? 0) >= 5) {
      throw new Error('Maximum 5 members allowed per shared space.');
    }

    const { error } = await supabase.from('shared_space_members').insert({
      id: generateId(),
      space_id: spaceId,
      user_id: userId,
      role: 'member',
      joined_at: nowIsoUtc(),
    });
    if (error) throw new Error(error.message);
  },

  async removeMemberFromSpace(spaceId: string, userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');
    const { error } = await supabase
      .from('shared_space_members')
      .delete()
      .eq('space_id', spaceId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  },

  async listSharedSpaceItems(spaceId: string): Promise<SharedSpaceItem[]> {
    const supabase = getSupabaseClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from('shared_space_items')
      .select('*')
      .eq('space_id', spaceId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return (data ?? []).map((r: any) => ({
      id: r.id,
      spaceId: r.space_id,
      itemType: r.item_type as SharedSpaceItemType,
      title: r.title,
      content: r.content ?? null,
      amount: r.amount !== null && r.amount !== undefined ? Number(r.amount) : null,
      financeKind: r.finance_kind ?? null,
      category: r.category ?? null,
      itemDate: r.item_date ?? null,
      isDone: Boolean(r.is_done),
      createdBy: r.created_by,
      createdByName: r.created_by_name ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async createSharedSpaceItem(input: {
    spaceId: string;
    itemType: SharedSpaceItemType;
    title: string;
    content?: string | null;
    amount?: number | null;
    financeKind?: 'expense' | 'income' | null;
    category?: string | null;
    itemDate?: string | null;
    createdBy: string;
    createdByName: string | null;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');

    const now = nowIsoUtc();
    const { error } = await supabase.from('shared_space_items').insert({
      id: generateId(),
      space_id: input.spaceId,
      item_type: input.itemType,
      title: input.title.trim(),
      content: input.content?.trim() || null,
      amount: input.amount ?? null,
      finance_kind: input.financeKind ?? null,
      category: input.category ?? null,
      item_date: input.itemDate ?? getLocalDateString(),
      is_done: false,
      created_by: input.createdBy,
      created_by_name: input.createdByName,
      created_at: now,
      updated_at: now,
    });
    if (error) throw new Error(error.message);
  },

  async toggleSharedTaskDone(itemId: string, nextDone: boolean): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');
    const { error } = await supabase
      .from('shared_space_items')
      .update({
        is_done: nextDone,
        updated_at: nowIsoUtc(),
      })
      .eq('id', itemId);
    if (error) throw new Error(error.message);
  },

  async deleteSharedSpaceItem(itemId: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Cloud sync is not configured.');
    const { error } = await supabase
      .from('shared_space_items')
      .update({
        deleted_at: nowIsoUtc(),
        updated_at: nowIsoUtc(),
      })
      .eq('id', itemId);
    if (error) throw new Error(error.message);
  },
};
