import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Linking, Platform } from 'react-native';
import { create } from 'zustand';
import { initializeDatabase } from '../db/init';
import {
  diaryRepository,
  type CreateDiaryInput,
  type UpdateDiaryInput,
} from '../repositories/diaryRepository';
import {
  debtRepository,
  type CreateDebtInput,
  type UpdateDebtInput,
} from '../repositories/debtRepository';
import {
  expenseRepository,
  type CreateExpenseInput,
  type UpdateExpenseInput,
} from '../repositories/expenseRepository';
import {
  incomeRepository,
  type CreateIncomeInput,
  type UpdateIncomeInput,
} from '../repositories/incomeRepository';
import {
  subscriptionRepository,
  type CreateSubscriptionInput,
  type UpdateSubscriptionInput,
} from '../repositories/subscriptionRepository';
import {
  taskFolderRepository,
  type CreateTaskFolderInput,
  type UpdateTaskFolderInput,
} from '../repositories/taskFolderRepository';
import {
  taskRepository,
  type CreateTaskInput,
  type UpdateTaskInput,
} from '../repositories/taskRepository';
import { backupService, type ImportSummary } from '../services/backupService';
import { localSyncAdapter } from '../services/localSyncAdapter';
import { getSupabaseClient } from '../services/supabaseClient';
import { syncService } from '../services/syncService';
import type {
  Debt,
  DebtHistoryEntry,
  DiaryEntry,
  Expense,
  Income,
  Subscription,
  SyncState,
  Task,
  TaskCompletion,
  TaskFolder,
  UserPaidTier,
} from '../types/models';
import { getLocalDateString } from '../utils/id';

// Local user UUID placeholder until Supabase Auth is wired in Week 4
const LOCAL_DEFAULT_USER_ID = '00000000-0000-4000-8000-000000000001';
const PROFILE_STORAGE_KEY = 'myrutin_user_profile';

interface AppStoreState {
  isReady: boolean;
  userId: string;
  authEmail: string | null;
  profileName: string;
  profileAvatarUrl: string | null;
  userPaidTier: UserPaidTier;
  isCloudConnected: boolean;
  isOnline: boolean;
  syncState: SyncState;
  lastSyncedAt: string | null;
  tabRefreshTicks: Record<string, number>;

  taskFolders: TaskFolder[];
  tasks: Task[];
  todayCompletions: TaskCompletion[];
  allCompletions: TaskCompletion[];
  subscriptions: Subscription[];
  expenses: Expense[];
  incomes: Income[];
  debts: Debt[];
  diaryEntries: DiaryEntry[];

  bootstrap: () => void;
  refreshAll: () => void;
  requestTabRefresh: (routeName: string) => void;
  startNetworkListener: () => () => void;
  initCloudAuth: () => () => void;
  signInWithGoogleCloud: () => Promise<void>;
  signInCloud: (email: string, password: string) => Promise<void>;
  signUpCloud: (email: string, password: string) => Promise<string>;
  signOutCloud: () => Promise<void>;
  updateUserProfile: (name: string, avatarUrl: string | null) => Promise<void>;
  triggerSync: (options?: { forceFullPull?: boolean }) => Promise<void>;

  addTaskFolder: (input: Omit<CreateTaskFolderInput, 'userId'>) => void;
  updateTaskFolder: (id: string, input: UpdateTaskFolderInput) => void;
  reorderTaskFolders: (orderedIds: string[]) => void;
  deleteTaskFolder: (id: string) => void;

  addTask: (input: Omit<CreateTaskInput, 'userId'>) => void;
  updateTask: (id: string, input: UpdateTaskInput) => void;
  deleteTask: (id: string) => void;
  toggleTaskDoneToday: (taskId: string) => void;

  addSubscription: (input: Omit<CreateSubscriptionInput, 'userId'>) => void;
  updateSubscription: (id: string, input: UpdateSubscriptionInput) => void;
  deleteSubscription: (id: string) => void;

  addExpense: (input: Omit<CreateExpenseInput, 'userId'>) => void;
  updateExpense: (id: string, input: UpdateExpenseInput) => void;
  toggleExpensePaid: (id: string) => void;
  deleteExpense: (id: string) => void;

  addIncome: (input: Omit<CreateIncomeInput, 'userId'>) => void;
  updateIncome: (id: string, input: UpdateIncomeInput) => void;
  deleteIncome: (id: string) => void;

  addDebt: (input: Omit<CreateDebtInput, 'userId'>) => void;
  updateDebt: (id: string, input: UpdateDebtInput) => void;
  updateDebtHistory: (
    id: string,
    history: DebtHistoryEntry[],
    syncValues?: { amount?: number; paidAmount?: number }
  ) => void;
  toggleDebtSettled: (id: string) => void;
  deleteDebt: (id: string) => void;

  addDiaryEntry: (input: Omit<CreateDiaryInput, 'userId'>) => void;
  updateDiaryEntry: (id: string, input: UpdateDiaryInput) => void;
  deleteDiaryEntry: (id: string) => void;

  exportBackupJson: () => string;
  importBackupJson: (rawJson: string) => ImportSummary;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  isReady: false,
  userId: LOCAL_DEFAULT_USER_ID,
  authEmail: null,
  profileName: '',
  profileAvatarUrl: null,
  userPaidTier: 'free',
  isCloudConnected: false,
  isOnline: true,
  syncState: 'synced',
  lastSyncedAt: null,
  tabRefreshTicks: {},

  taskFolders: [],
  tasks: [],
  todayCompletions: [],
  allCompletions: [],
  subscriptions: [],
  expenses: [],
  incomes: [],
  debts: [],
  diaryEntries: [],

  bootstrap: () => {
    initializeDatabase();
    get().refreshAll();
    set({ isReady: true });
    void AsyncStorage.getItem(PROFILE_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          name?: string;
          avatarUrl?: string | null;
          paid?: UserPaidTier;
        };
        set((state) => ({
          profileName: parsed.name || state.profileName,
          profileAvatarUrl:
            parsed.avatarUrl !== undefined ? parsed.avatarUrl : state.profileAvatarUrl,
          userPaidTier: parsed.paid || state.userPaidTier,
        }));
      })
      .catch(() => {
        // ignore profile load error
      });
  },

  refreshAll: () => {
    const { userId } = get();
    const today = getLocalDateString();
    set({
      taskFolders: taskFolderRepository.getAll(userId),
      tasks: taskRepository.getAllActive(userId),
      todayCompletions: taskRepository.getCompletionsForDate(userId, today),
      allCompletions: taskRepository.getAllCompletions(userId),
      subscriptions: subscriptionRepository.getAll(userId),
      expenses: expenseRepository.getAll(userId),
      incomes: incomeRepository.getAll(userId),
      debts: debtRepository.getAll(userId),
      diaryEntries: diaryRepository.getAll(userId),
    });
  },

  requestTabRefresh: (routeName: string) => {
    set((state) => ({
      tabRefreshTicks: {
        ...state.tabRefreshTicks,
        [routeName]: (state.tabRefreshTicks[routeName] ?? 0) + 1,
      },
    }));
  },

  startNetworkListener: () => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      const wasOffline = !get().isOnline;
      set({
        isOnline: online,
        syncState: online ? 'synced' : 'offline',
      });

      if (online && wasOffline) {
        void get().triggerSync();
      }
    });
    return unsubscribe;
  },

  initCloudAuth: () => {
    const supabase = getSupabaseClient();
    if (!supabase) return () => {};

    let unsubscribeRealtime: (() => void) | null = null;

    const activateUser = (
      uid: string,
      email: string | null,
      metadata?: Record<string, any>
    ) => {
      localSyncAdapter.adoptLocalDataForUser(LOCAL_DEFAULT_USER_ID, uid);
      const metaName =
        (typeof metadata?.full_name === 'string' && metadata.full_name.trim()) ||
        (typeof metadata?.name === 'string' && metadata.name.trim()) ||
        (email ? email.split('@')[0] : '');
      const metaAvatar =
        (typeof metadata?.avatar_url === 'string' && metadata.avatar_url) ||
        (typeof metadata?.picture === 'string' && metadata.picture) ||
        null;
      set((state) => ({
        userId: uid,
        authEmail: email,
        profileName: state.profileName || metaName,
        profileAvatarUrl: state.profileAvatarUrl ?? metaAvatar,
        isCloudConnected: true,
      }));
      get().refreshAll();

      // Sync / ensure public.users row and read `paid` tier ('free' | 'premium' | ...)
      void (async () => {
        try {
          const { data: existingUser } = await supabase
            .from('users')
            .select('paid, full_name, avatar_url')
            .eq('id', uid)
            .maybeSingle();

          if (existingUser) {
            const nextPaid: UserPaidTier =
              typeof existingUser.paid === 'string' && existingUser.paid.trim()
                ? existingUser.paid.trim()
                : 'free';
            set((state) => ({
              userPaidTier: nextPaid,
              profileName: state.profileName || existingUser.full_name || metaName,
              profileAvatarUrl: state.profileAvatarUrl ?? existingUser.avatar_url ?? metaAvatar,
            }));
          } else {
            await supabase.from('users').insert({
              id: uid,
              email,
              full_name: metaName || null,
              avatar_url: metaAvatar,
              paid: 'free',
            });
            set({ userPaidTier: 'free' });
          }
        } catch {
          // ignore if public.users table not yet migrated on Supabase
        }
      })();

      if (unsubscribeRealtime) {
        unsubscribeRealtime();
      }
      unsubscribeRealtime = syncService.subscribeRealtime(uid, () => {
        get().refreshAll();
      });

      if (get().isOnline) {
        void get().triggerSync({ forceFullPull: true }).catch(() => {});
      }
    };

    const deactivateUser = () => {
      if (unsubscribeRealtime) {
        unsubscribeRealtime();
        unsubscribeRealtime = null;
      }
      set({
        userId: LOCAL_DEFAULT_USER_ID,
        authEmail: null,
        userPaidTier: 'free',
        isCloudConnected: false,
      });
      get().refreshAll();
    };

    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) {
        activateUser(user.id, user.email ?? null, user.user_metadata);
      }
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (user) {
        activateUser(user.id, user.email ?? null, user.user_metadata);
      } else {
        deactivateUser();
      }
    });

    // Handle native OAuth deep link callback (apptracker://auth-callback#access_token=... or ?code=...)
    const handleOAuthUrl = async (url: string | null) => {
      if (!url || !url.includes('auth-callback')) return;
      try {
        const hashIdx = url.indexOf('#');
        const queryIdx = url.indexOf('?');
        const hashParams =
          hashIdx >= 0 ? new URLSearchParams(url.slice(hashIdx + 1)) : null;
        const queryParams =
          queryIdx >= 0
            ? new URLSearchParams(
                url.slice(queryIdx + 1, hashIdx >= 0 ? hashIdx : undefined)
              )
            : null;

        const accessToken = hashParams?.get('access_token');
        const refreshToken = hashParams?.get('refresh_token');
        const code = queryParams?.get('code');

        if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
        } else if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        }
      } catch {
        // ignore malformed callback URL
      }
    };

    const linkSub =
      Platform.OS !== 'web'
        ? Linking.addEventListener('url', (event) => {
            void handleOAuthUrl(event.url);
          })
        : null;

    if (Platform.OS !== 'web') {
      void Linking.getInitialURL().then((initialUrl) => {
        void handleOAuthUrl(initialUrl ?? null);
      });
    }

    return () => {
      authSub.subscription.unsubscribe();
      linkSub?.remove();
      if (unsubscribeRealtime) unsubscribeRealtime();
    };
  },

  signInWithGoogleCloud: async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase URL & Anon Key are not configured.');
    }

    if (Platform.OS === 'web') {
      const redirectTo =
        typeof window !== 'undefined' ? window.location.origin : undefined;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) throw new Error(error.message);
      return;
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: 'apptracker://auth-callback',
        skipBrowserRedirect: true,
      },
    });
    if (error) throw new Error(error.message);
    if (data?.url) {
      await Linking.openURL(data.url);
    }
  },

  signInCloud: async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase URL & Anon Key are not configured.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    if (data.user) {
      localSyncAdapter.adoptLocalDataForUser(LOCAL_DEFAULT_USER_ID, data.user.id);
      set({
        userId: data.user.id,
        authEmail: data.user.email ?? email.trim(),
        isCloudConnected: true,
      });
      get().refreshAll();
      await get().triggerSync();
    }
  },

  signUpCloud: async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase URL & Anon Key are not configured.');
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    if (data.session && data.user) {
      localSyncAdapter.adoptLocalDataForUser(LOCAL_DEFAULT_USER_ID, data.user.id);
      set({
        userId: data.user.id,
        authEmail: data.user.email ?? email.trim(),
        isCloudConnected: true,
      });
      get().refreshAll();
      await get().triggerSync();
      return 'Account created & connected.';
    }
    return 'Account created. Check your email to verify.';
  },

  signOutCloud: async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    set({
      userId: LOCAL_DEFAULT_USER_ID,
      authEmail: null,
      userPaidTier: 'free',
      isCloudConnected: false,
    });
    get().refreshAll();
  },

  updateUserProfile: async (name, avatarUrl) => {
    const cleanName = name.trim();
    const currentPaid = get().userPaidTier;
    set({
      profileName: cleanName,
      profileAvatarUrl: avatarUrl,
    });
    await AsyncStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ name: cleanName, avatarUrl, paid: currentPaid })
    ).catch(() => {});

    const supabase = getSupabaseClient();
    const uid = get().userId;
    if (supabase && get().isCloudConnected) {
      try {
        await supabase.auth.updateUser({
          data: {
            full_name: cleanName,
          },
        });
        await supabase
          .from('users')
          .update({
            full_name: cleanName || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', uid);
      } catch {
        // keep local profile even if remote metadata update fails
      }
    }
  },

  triggerSync: async (options) => {
    get().refreshAll();
    const minSpin = new Promise((resolve) => setTimeout(resolve, 1600));

    if (!get().isOnline) {
      set({ syncState: 'syncing' });
      await minSpin;
      set({ syncState: 'offline' });
      return;
    }

    set({ syncState: 'syncing' });
    try {
      const [result] = await Promise.all([
        syncService.runDeltaSync(get().userId, options),
        minSpin,
      ]);
      get().refreshAll();
      set({
        syncState: 'synced',
        lastSyncedAt: result.syncedAt,
      });
      if (options?.forceFullPull && result.errors.length > 0) {
        throw new Error(result.errors[0]);
      }
    } catch (err) {
      await minSpin;
      set({ syncState: get().isOnline ? 'synced' : 'offline' });
      if (options?.forceFullPull) {
        throw err;
      }
    }
  },

  addTaskFolder: (input) => {
    const { userId, isOnline } = get();
    taskFolderRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateTaskFolder: (id, input) => {
    taskFolderRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  reorderTaskFolders: (orderedIds) => {
    taskFolderRepository.reorder(orderedIds);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteTaskFolder: (id) => {
    const { userId, isOnline } = get();
    taskFolderRepository.softDeleteCascade(userId, id);
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  addTask: (input) => {
    const { userId, isOnline } = get();
    taskRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateTask: (id, input) => {
    taskRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteTask: (id) => {
    taskRepository.softDelete(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  toggleTaskDoneToday: (taskId) => {
    const { userId, isOnline } = get();
    taskRepository.toggleCompletion(userId, taskId, getLocalDateString(), 'completed');
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  addSubscription: (input) => {
    const { userId, isOnline } = get();
    subscriptionRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateSubscription: (id, input) => {
    subscriptionRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteSubscription: (id) => {
    subscriptionRepository.softDelete(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  addExpense: (input) => {
    const { userId, isOnline } = get();
    expenseRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateExpense: (id, input) => {
    expenseRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  toggleExpensePaid: (id) => {
    expenseRepository.togglePaid(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteExpense: (id) => {
    expenseRepository.softDelete(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  addIncome: (input) => {
    const { userId, isOnline } = get();
    incomeRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateIncome: (id, input) => {
    incomeRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteIncome: (id) => {
    incomeRepository.softDelete(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  addDebt: (input) => {
    const { userId, isOnline } = get();
    debtRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateDebt: (id, input) => {
    debtRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  updateDebtHistory: (id, history, syncValues) => {
    debtRepository.updateHistory(id, history, syncValues);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  toggleDebtSettled: (id) => {
    debtRepository.toggleSettled(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteDebt: (id) => {
    debtRepository.softDelete(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  addDiaryEntry: (input) => {
    const { userId, isOnline } = get();
    diaryRepository.create({ ...input, userId });
    get().refreshAll();
    if (isOnline) void get().triggerSync();
  },

  updateDiaryEntry: (id, input) => {
    diaryRepository.update(id, input);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  deleteDiaryEntry: (id) => {
    diaryRepository.softDelete(id);
    get().refreshAll();
    if (get().isOnline) void get().triggerSync();
  },

  exportBackupJson: () => {
    const { userId } = get();
    return backupService.exportAll(userId);
  },

  importBackupJson: (rawJson) => {
    const { userId, isOnline, isCloudConnected } = get();
    const summary = backupService.importAll(userId, rawJson);
    get().refreshAll();
    if (isOnline && isCloudConnected) {
      void get().triggerSync();
    }
    return summary;
  },
}));
