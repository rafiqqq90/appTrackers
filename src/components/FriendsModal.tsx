import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  ChevronRight,
  Eye,
  Lock,
  Plus,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import { FormModal } from './FormModal';
import { useLanguage } from '../i18n/useLanguage';
import {
  friendsService,
  type FriendStalkedData,
} from '../services/friendsService';
import { useAppStore } from '../store/useAppStore';
import { useThemeColors } from '../theme/useTheme';
import type {
  FriendshipRecord,
  ModuleSharePermissions,
  SharedSpace,
  SharedSpaceItem,
  SharedSpaceItemType,
} from '../types/models';
import { formatCurrency, formatDisplayDate } from '../utils/formatters';

interface FriendsModalProps {
  visible: boolean;
  onClose: () => void;
  onRequestSignIn: () => void;
}

type MainTab = 'friends' | 'requests' | 'spaces';
type StalkModuleTab = 'tasks' | 'finance' | 'notes';

export function FriendsModal({
  visible,
  onClose,
  onRequestSignIn,
}: FriendsModalProps) {
  const { isDark, colors } = useThemeColors();
  const { pick } = useLanguage();
  const userId = useAppStore((s) => s.userId);
  const profileName = useAppStore((s) => s.profileName);
  const authEmail = useAppStore((s) => s.authEmail);
  const isCloudConnected = useAppStore((s) => s.isCloudConnected);

  const [activeTab, setActiveTab] = useState<MainTab>('friends');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [friendships, setFriendships] = useState<FriendshipRecord[]>([]);
  const [spaces, setSpaces] = useState<SharedSpace[]>([]);

  // Add Friend by Email
  const [friendEmail, setFriendEmail] = useState('');

  // Stalk Friend Read-Only View
  const [stalkingRecord, setStalkingRecord] = useState<FriendshipRecord | null>(
    null
  );
  const [stalkTab, setStalkTab] = useState<StalkModuleTab>('tasks');
  const [stalkLoading, setStalkLoading] = useState(false);
  const [stalkData, setStalkData] = useState<FriendStalkedData | null>(null);

  // Shared Space Workspace View
  const [activeSpace, setActiveSpace] = useState<SharedSpace | null>(null);
  const [spaceItems, setSpaceItems] = useState<SharedSpaceItem[]>([]);
  const [spaceLoading, setSpaceLoading] = useState(false);
  const [spaceTab, setSpaceTab] = useState<SharedSpaceItemType>('task');
  const [showCreateSpace, setShowCreateSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  // New Shared Space Item Form
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemContent, setNewItemContent] = useState('');
  const [newItemAmount, setNewItemAmount] = useState('');
  const [newFinanceKind, setNewFinanceKind] = useState<'expense' | 'income'>(
    'expense'
  );

  const loadAll = useCallback(async () => {
    if (!isCloudConnected || !userId) return;
    setLoading(true);
    try {
      const [fList, sList] = await Promise.all([
        friendsService.listFriendships(userId),
        friendsService.listSharedSpaces(userId),
      ]);
      setFriendships(fList);
      setSpaces(sList);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load friends.',
      });
    } finally {
      setLoading(false);
    }
  }, [isCloudConnected, userId]);

  useEffect(() => {
    if (visible) {
      setStatusMsg(null);
      setStalkingRecord(null);
      setActiveSpace(null);
      setShowCreateSpace(false);
      void loadAll();
    }
  }, [visible, loadAll]);

  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === 'accepted'),
    [friendships]
  );

  const incomingRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && !f.isOutgoing),
    [friendships]
  );

  const outgoingRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.isOutgoing),
    [friendships]
  );

  const handleSendRequest = async () => {
    setStatusMsg(null);
    if (!friendEmail.trim()) return;
    setBusy(true);
    try {
      await friendsService.sendFriendRequestByEmail(userId, friendEmail);
      setFriendEmail('');
      setStatusMsg({
        type: 'success',
        text: pick('Friend request sent.', 'Permintaan rakan dihantar.'),
      });
      await loadAll();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : pick('Failed to send friend request.', 'Gagal menghantar permintaan.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (
    friendshipId: string,
    decision: 'accepted' | 'declined'
  ) => {
    setStatusMsg(null);
    setBusy(true);
    try {
      await friendsService.respondToFriendRequest(friendshipId, decision);
      await loadAll();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to respond.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMyShare = async (
    record: FriendshipRecord,
    mod: keyof ModuleSharePermissions
  ) => {
    const nextShares: ModuleSharePermissions = {
      ...record.myShares,
      [mod]: !record.myShares[mod],
    };
    setFriendships((prev) =>
      prev.map((f) =>
        f.id === record.id ? { ...f, myShares: nextShares } : f
      )
    );
    try {
      await friendsService.updateMySharePermissions(record, nextShares);
    } catch {
      await loadAll();
    }
  };

  const handleOpenStalk = async (record: FriendshipRecord) => {
    setStalkingRecord(record);
    const firstAllowed: StalkModuleTab = record.theirShares.tasks
      ? 'tasks'
      : record.theirShares.finance
      ? 'finance'
      : 'notes';
    setStalkTab(firstAllowed);
    setStalkLoading(true);
    try {
      const data = await friendsService.fetchFriendStalkedData(
        record.friend.id,
        record.theirShares
      );
      setStalkData(data);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load friend data.',
      });
    } finally {
      setStalkLoading(false);
    }
  };

  const handleOpenSpace = async (space: SharedSpace) => {
    setActiveSpace(space);
    setSpaceTab('task');
    setNewItemTitle('');
    setNewItemContent('');
    setNewItemAmount('');
    setSpaceLoading(true);
    try {
      const items = await friendsService.listSharedSpaceItems(space.id);
      setSpaceItems(items);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load group items.',
      });
    } finally {
      setSpaceLoading(false);
    }
  };

  const handleCreateSpace = async () => {
    setStatusMsg(null);
    if (!newSpaceName.trim()) return;
    setBusy(true);
    try {
      const created = await friendsService.createSharedSpace(
        userId,
        newSpaceName,
        selectedMemberIds
      );
      setNewSpaceName('');
      setSelectedMemberIds([]);
      setShowCreateSpace(false);
      await loadAll();
      await handleOpenSpace(created);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create group.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddSharedItem = async () => {
    if (!activeSpace || !newItemTitle.trim()) return;
    if (spaceTab === 'finance') {
      const amt = Number.parseFloat(newItemAmount);
      if (Number.isNaN(amt) || amt <= 0) return;
    }
    setBusy(true);
    try {
      await friendsService.createSharedSpaceItem({
        spaceId: activeSpace.id,
        itemType: spaceTab,
        title: newItemTitle,
        content: spaceTab === 'note' ? newItemContent : null,
        amount:
          spaceTab === 'finance' ? Number.parseFloat(newItemAmount) : null,
        financeKind: spaceTab === 'finance' ? newFinanceKind : null,
        createdBy: userId,
        createdByName:
          profileName.trim() || (authEmail ? authEmail.split('@')[0] : 'Member'),
      });
      setNewItemTitle('');
      setNewItemContent('');
      setNewItemAmount('');
      const items = await friendsService.listSharedSpaceItems(activeSpace.id);
      setSpaceItems(items);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save item.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddMemberToActiveSpace = async (friendId: string) => {
    if (!activeSpace) return;
    setBusy(true);
    try {
      await friendsService.addMemberToSpace(activeSpace.id, friendId);
      const updatedSpaces = await friendsService.listSharedSpaces(userId);
      setSpaces(updatedSpaces);
      const refreshed = updatedSpaces.find((s) => s.id === activeSpace.id) ?? null;
      setActiveSpace(refreshed);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to add member.',
      });
    } finally {
      setBusy(false);
    }
  };

  const modalTitle = stalkingRecord
    ? stalkingRecord.friend.fullName ||
      stalkingRecord.friend.email ||
      pick('Friend Data', 'Data Rakan')
    : activeSpace
    ? `${activeSpace.name} (${activeSpace.members.length}/5)`
    : pick('Friends & Together', 'Rakan & Bersama');

  const renderAvatar = (
    avatarUrl: string | null,
    name: string | null,
    email: string | null
  ) => {
    const label = (name?.trim() || email?.trim() || 'U').charAt(0).toUpperCase();
    if (avatarUrl) {
      return (
        <Image
          source={{ uri: avatarUrl }}
          className="w-9 h-9 rounded-full bg-zinc-200 dark:bg-[#1C1C1F]"
          resizeMode="cover"
        />
      );
    }
    return (
      <View className="w-9 h-9 rounded-full bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center">
        <Text className="text-[14px] font-bold text-white dark:text-[#0A0A0B]">
          {label}
        </Text>
      </View>
    );
  };

  return (
    <FormModal
      visible={visible}
      title={modalTitle}
      onClose={onClose}
      onBack={
        stalkingRecord
          ? () => {
              setStalkingRecord(null);
              setStalkData(null);
            }
          : activeSpace
          ? () => setActiveSpace(null)
          : undefined
      }
    >
      {!isCloudConnected ? (
        <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-5 items-center">
          <Users size={28} color={colors.iconStrong} />
          <Text className="text-[15.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-2.5 text-center">
            {pick('Sign in required for Friends', 'Log masuk diperlukan untuk Rakan')}
          </Text>
          <Text className="text-[13.5px] text-zinc-500 dark:text-zinc-400 mt-1 text-center mb-4">
            {pick(
              'Sign in with Google to add friends by email, share modules, and collaborate.',
              'Log masuk dengan Google untuk tambah rakan melalui emel, kongsi modul, dan bekerjasama.'
            )}
          </Text>
          <Pressable
            onPress={() => {
              onClose();
              onRequestSignIn();
            }}
            className="px-4 py-2.5 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5]"
          >
            <Text className="text-[13.5px] font-semibold text-white dark:text-[#0A0A0B]">
              {pick('Sign In', 'Log Masuk')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View>
          {statusMsg ? (
            <View
              className={`rounded-xl px-3.5 py-2.5 mb-3 border ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/25'
                  : 'bg-red-500/10 border-red-500/25'
              }`}
            >
              <Text
                className={`text-[13px] ${
                  statusMsg.type === 'success'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {statusMsg.text}
              </Text>
            </View>
          ) : null}

          {/* ================= 1. READ-ONLY FRIEND DATA STALKER ================= */}
          {stalkingRecord ? (
            <View>
              <View className="flex-row items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 mb-3">
                <Lock size={13} color={colors.warning} />
                <Text className="text-[12.5px] font-medium text-amber-700 dark:text-amber-300 flex-1">
                  {pick(
                    'Read-only mode · You cannot edit or delete your friend’s data.',
                    'Mod baca sahaja · Anda tidak boleh ubah atau padam data rakan.'
                  )}
                </Text>
              </View>

              {!stalkingRecord.theirShares.tasks &&
              !stalkingRecord.theirShares.finance &&
              !stalkingRecord.theirShares.notes ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-5 items-center">
                  <Text className="text-[14.5px] font-medium text-zinc-700 dark:text-zinc-300 text-center">
                    {pick(
                      'This friend has not enabled any shared modules for you yet.',
                      'Rakan ini belum membenarkan sebarang modul untuk dilihat.'
                    )}
                  </Text>
                </View>
              ) : (
                <>
                  {/* Allowed Module Tabs */}
                  <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] mb-3.5">
                    {(
                      [
                        {
                          key: 'tasks' as const,
                          label: pick('Tasks', 'Tugasan'),
                          allowed: stalkingRecord.theirShares.tasks,
                        },
                        {
                          key: 'finance' as const,
                          label: pick('Finance', 'Kewangan'),
                          allowed: stalkingRecord.theirShares.finance,
                        },
                        {
                          key: 'notes' as const,
                          label: pick('Notes', 'Nota'),
                          allowed: stalkingRecord.theirShares.notes,
                        },
                      ] as const
                    )
                      .filter((m) => m.allowed)
                      .map((m) => {
                        const active = stalkTab === m.key;
                        return (
                          <Pressable
                            key={m.key}
                            onPress={() => setStalkTab(m.key)}
                            className={`flex-1 py-2 rounded-lg items-center ${
                              active
                                ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                                : ''
                            }`}
                          >
                            <Text
                              className={`text-[13.5px] font-semibold ${
                                active
                                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {m.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                  </View>

                  {stalkLoading ? (
                    <View className="py-8 items-center">
                      <ActivityIndicator size="small" color={colors.iconStrong} />
                    </View>
                  ) : (
                    /* Strictly Disabled / Non-Interactive Container */
                    <View pointerEvents="none" className="opacity-90 gap-2.5">
                      {stalkTab === 'tasks' ? (
                        (stalkData?.tasks.length ?? 0) === 0 ? (
                          <Text className="text-[13.5px] text-zinc-500 text-center py-4">
                            {pick('No tasks found.', 'Tiada tugasan.')}
                          </Text>
                        ) : (
                          stalkData?.tasks.map((t) => (
                            <View
                              key={t.id}
                              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-2.5"
                            >
                              <View className="flex-row items-center justify-between gap-2">
                                <Text className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] flex-1">
                                  {t.title}
                                </Text>
                                <Text className="text-[11.5px] text-zinc-500 uppercase">
                                  {t.recurrenceType}
                                </Text>
                              </View>
                              {t.description ? (
                                <Text className="text-[13px] text-zinc-500 mt-0.5">
                                  {t.description}
                                </Text>
                              ) : null}
                            </View>
                          ))
                        )
                      ) : stalkTab === 'finance' ? (
                        <>
                          <View className="flex-row gap-2">
                            <View className="flex-1 bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3">
                              <Text className="text-[12px] text-zinc-500">
                                {pick('Income', 'Pendapatan')}
                              </Text>
                              <Text className="text-[16px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {formatCurrency(
                                  (stalkData?.incomes ?? []).reduce(
                                    (s, i) => s + i.amount,
                                    0
                                  )
                                )}
                              </Text>
                            </View>
                            <View className="flex-1 bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3">
                              <Text className="text-[12px] text-zinc-500">
                                {pick('Expenses', 'Perbelanjaan')}
                              </Text>
                              <Text className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5">
                                {formatCurrency(
                                  (stalkData?.expenses ?? []).reduce(
                                    (s, e) => s + e.amount,
                                    0
                                  )
                                )}
                              </Text>
                            </View>
                          </View>

                          {(stalkData?.expenses ?? []).slice(0, 15).map((e) => (
                            <View
                              key={e.id}
                              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-2.5 flex-row items-center justify-between"
                            >
                              <View className="flex-1 pr-2">
                                <Text className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]">
                                  {e.itemName}
                                </Text>
                                <Text className="text-[12px] text-zinc-500">
                                  {e.category} · {formatDisplayDate(e.expenseDate)}
                                </Text>
                              </View>
                              <Text className="text-[14px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                                {formatCurrency(e.amount)}
                              </Text>
                            </View>
                          ))}
                        </>
                      ) : (stalkData?.notes.length ?? 0) === 0 ? (
                        <Text className="text-[13.5px] text-zinc-500 text-center py-4">
                          {pick('No notes found.', 'Tiada nota.')}
                        </Text>
                      ) : (
                        stalkData?.notes.map((n) => (
                          <View
                            key={n.id}
                            className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-3"
                          >
                            <View className="flex-row items-center justify-between gap-2">
                              <Text className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] flex-1">
                                {n.title || pick('Untitled', 'Tanpa Tajuk')}
                              </Text>
                              <Text className="text-[11.5px] text-zinc-500">
                                {formatDisplayDate(n.entryDate)}
                              </Text>
                            </View>
                            {n.content ? (
                              <Text className="text-[13px] text-zinc-600 dark:text-zinc-400 mt-1">
                                {n.content}
                              </Text>
                            ) : null}
                          </View>
                        ))
                      )}
                    </View>
                  )}
                </>
              )}
            </View>
          ) : activeSpace ? (
            /* ================= 2. COLLABORATIVE SHARED SPACE (UP TO 5 PEOPLE) ================= */
            <View>
              {/* Members strip + Add member (max 5) */}
              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-3">
                <Text className="text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                  {pick(
                    `Members (${activeSpace.members.length}/5)`,
                    `Ahli (${activeSpace.members.length}/5)`
                  )}
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {activeSpace.members.map((m) => (
                    <View
                      key={m.id}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] flex-row items-center gap-1.5"
                    >
                      <Text className="text-[12.5px] font-medium text-zinc-800 dark:text-zinc-200">
                        {m.user?.fullName || m.user?.email?.split('@')[0] || 'Member'}
                      </Text>
                    </View>
                  ))}
                </View>

                {activeSpace.ownerId === userId &&
                activeSpace.members.length < 5 ? (
                  <View className="mt-2.5 pt-2.5 border-t border-black/5 dark:border-white/5">
                    <Text className="text-[12px] text-zinc-500 mb-1.5">
                      {pick('Add friend to group:', 'Tambah rakan ke kumpulan:')}
                    </Text>
                    <View className="flex-row flex-wrap gap-1.5">
                      {acceptedFriends
                        .filter(
                          (f) =>
                            !activeSpace.members.some(
                              (m) => m.userId === f.friend.id
                            )
                        )
                        .map((f) => (
                          <Pressable
                            key={f.id}
                            disabled={busy}
                            onPress={() =>
                              void handleAddMemberToActiveSpace(f.friend.id)
                            }
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5] flex-row items-center gap-1"
                          >
                            <Plus
                              size={11}
                              color={isDark ? '#0A0A0B' : '#FFFFFF'}
                            />
                            <Text className="text-[12px] font-semibold text-white dark:text-[#0A0A0B]">
                              {f.friend.fullName ||
                                f.friend.email?.split('@')[0] ||
                                'Friend'}
                            </Text>
                          </Pressable>
                        ))}
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Collaborative Module Tabs */}
              <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] mb-3">
                {(
                  [
                    { key: 'task' as const, label: pick('Tasks', 'Tugasan') },
                    { key: 'finance' as const, label: pick('Finance', 'Kewangan') },
                    { key: 'note' as const, label: pick('Notes', 'Nota') },
                  ] as const
                ).map((t) => {
                  const active = spaceTab === t.key;
                  return (
                    <Pressable
                      key={t.key}
                      onPress={() => setSpaceTab(t.key)}
                      className={`flex-1 py-2 rounded-lg items-center ${
                        active
                          ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                          : ''
                      }`}
                    >
                      <Text
                        className={`text-[13.5px] font-semibold ${
                          active
                            ? 'text-zinc-900 dark:text-[#F4F4F5]'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Quick Add Form for Shared Tasks / Finance / Notes */}
              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-3 gap-2">
                {spaceTab === 'finance' ? (
                  <View className="flex-row gap-1.5">
                    {(['expense', 'income'] as const).map((k) => (
                      <Pressable
                        key={k}
                        onPress={() => setNewFinanceKind(k)}
                        className={`flex-1 py-1.5 rounded-lg border items-center ${
                          newFinanceKind === k
                            ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                            : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-[#2A2A30]'
                        }`}
                      >
                        <Text
                          className={`text-[12.5px] font-semibold ${
                            newFinanceKind === k
                              ? 'text-white dark:text-[#0A0A0B]'
                              : 'text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {k === 'expense'
                            ? pick('Expense', 'Perbelanjaan')
                            : pick('Income', 'Pendapatan')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <View className="flex-row gap-2">
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={newItemTitle}
                    onChangeText={setNewItemTitle}
                    placeholder={
                      spaceTab === 'task'
                        ? pick('New shared task...', 'Tugasan bersama baharu...')
                        : spaceTab === 'finance'
                        ? pick('Item / source...', 'Item / sumber...')
                        : pick('Note title...', 'Tajuk nota...')
                    }
                    className="flex-1 bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A30] rounded-lg px-3 py-2 text-[14px] text-zinc-900 dark:text-[#F4F4F5]"
                  />
                  {spaceTab === 'finance' ? (
                    <TextInput
                      placeholderTextColor={colors.placeholder}
                      value={newItemAmount}
                      onChangeText={setNewItemAmount}
                      keyboardType="decimal-pad"
                      placeholder="RM"
                      className="w-24 bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A30] rounded-lg px-3 py-2 text-[14px] text-zinc-900 dark:text-[#F4F4F5]"
                    />
                  ) : null}
                </View>

                {spaceTab === 'note' ? (
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={newItemContent}
                    onChangeText={setNewItemContent}
                    multiline
                    placeholder={pick('Write shared note...', 'Tulis nota bersama...')}
                    className="bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A30] rounded-lg px-3 py-2 text-[14px] text-zinc-900 dark:text-[#F4F4F5] min-h-[56px]"
                  />
                ) : null}

                <Pressable
                  onPress={() => void handleAddSharedItem()}
                  disabled={busy}
                  className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-2 items-center"
                >
                  <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                    {pick('Add', 'Tambah')}
                  </Text>
                </Pressable>
              </View>

              {/* Items List */}
              {spaceLoading ? (
                <View className="py-6 items-center">
                  <ActivityIndicator size="small" color={colors.iconStrong} />
                </View>
              ) : (
                <View className="gap-2">
                  {spaceItems
                    .filter((item) => item.itemType === spaceTab)
                    .map((item) => (
                      <View
                        key={item.id}
                        className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-2.5 flex-row items-center justify-between gap-2.5"
                      >
                        {item.itemType === 'task' ? (
                          <Pressable
                            onPress={() => {
                              void friendsService
                                .toggleSharedTaskDone(item.id, !item.isDone)
                                .then(() =>
                                  friendsService.listSharedSpaceItems(
                                    activeSpace.id
                                  )
                                )
                                .then(setSpaceItems);
                            }}
                            className={`w-5 h-5 rounded-md border items-center justify-center ${
                              item.isDone
                                ? 'bg-emerald-500 border-emerald-500'
                                : 'border-zinc-300 dark:border-zinc-600'
                            }`}
                          >
                            {item.isDone ? (
                              <Check size={12} color="#FFFFFF" strokeWidth={2.6} />
                            ) : null}
                          </Pressable>
                        ) : null}

                        <View className="flex-1 min-w-0">
                          <Text
                            className={`text-[14.5px] font-semibold ${
                              item.isDone
                                ? 'line-through text-zinc-400'
                                : 'text-zinc-900 dark:text-[#F4F4F5]'
                            }`}
                          >
                            {item.title}
                          </Text>
                          {item.content ? (
                            <Text className="text-[13px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                              {item.content}
                            </Text>
                          ) : null}
                          <Text className="text-[11.5px] text-zinc-400 mt-0.5">
                            {item.createdByName || 'Member'}
                          </Text>
                        </View>

                        {item.itemType === 'finance' && item.amount !== null ? (
                          <Text
                            className={`text-[14px] font-semibold ${
                              item.financeKind === 'income'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-zinc-900 dark:text-[#F4F4F5]'
                            }`}
                          >
                            {item.financeKind === 'income' ? '+' : '-'}
                            {formatCurrency(item.amount)}
                          </Text>
                        ) : null}

                        <Pressable
                          onPress={() => {
                            void friendsService
                              .deleteSharedSpaceItem(item.id)
                              .then(() =>
                                friendsService.listSharedSpaceItems(
                                  activeSpace.id
                                )
                              )
                              .then(setSpaceItems);
                          }}
                          hitSlop={6}
                          className="p-1.5 rounded-lg bg-red-500/10"
                        >
                          <Trash2 size={13} color={colors.danger} />
                        </Pressable>
                      </View>
                    ))}
                </View>
              )}
            </View>
          ) : (
            /* ================= 3. MAIN TABS: FRIENDS | REQUESTS | TOGETHER ================= */
            <>
              <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] mb-3.5">
                <Pressable
                  onPress={() => setActiveTab('friends')}
                  className={`flex-1 py-2 rounded-lg items-center ${
                    activeTab === 'friends'
                      ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                      : ''
                  }`}
                >
                  <Text
                    className={`text-[13px] font-semibold ${
                      activeTab === 'friends'
                        ? 'text-zinc-900 dark:text-[#F4F4F5]'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {pick('Friends', 'Rakan')} ({acceptedFriends.length})
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setActiveTab('requests')}
                  className={`flex-1 py-2 rounded-lg items-center ${
                    activeTab === 'requests'
                      ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                      : ''
                  }`}
                >
                  <Text
                    className={`text-[13px] font-semibold ${
                      activeTab === 'requests'
                        ? 'text-zinc-900 dark:text-[#F4F4F5]'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {pick('Requests', 'Permintaan')} ({incomingRequests.length})
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setActiveTab('spaces')}
                  className={`flex-1 py-2 rounded-lg items-center ${
                    activeTab === 'spaces'
                      ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                      : ''
                  }`}
                >
                  <Text
                    className={`text-[13px] font-semibold ${
                      activeTab === 'spaces'
                        ? 'text-zinc-900 dark:text-[#F4F4F5]'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {pick('Together', 'Bersama')} ({spaces.length})
                  </Text>
                </Pressable>
              </View>

              {loading ? (
                <View className="py-8 items-center">
                  <ActivityIndicator size="small" color={colors.iconStrong} />
                </View>
              ) : activeTab === 'friends' ? (
                <View>
                  {/* Add Friend by Existing Email */}
                  <Text className="text-[13.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {pick('Add Friend by Email', 'Tambah Rakan melalui Emel')}
                  </Text>
                  <View className="flex-row gap-2 mb-4">
                    <TextInput
                      placeholderTextColor={colors.placeholder}
                      value={friendEmail}
                      onChangeText={setFriendEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="friend@email.com"
                      className="flex-1 bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[14.5px] text-zinc-900 dark:text-[#F4F4F5]"
                    />
                    <Pressable
                      onPress={() => void handleSendRequest()}
                      disabled={busy}
                      className="px-3.5 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center flex-row gap-1.5"
                    >
                      <UserPlus
                        size={15}
                        color={isDark ? '#0A0A0B' : '#FFFFFF'}
                      />
                      <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                        {pick('Add', 'Tambah')}
                      </Text>
                    </Pressable>
                  </View>

                  {acceptedFriends.length === 0 ? (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-5 items-center">
                      <Text className="text-[14.5px] font-medium text-zinc-700 dark:text-zinc-300">
                        {pick('No friends yet', 'Belum ada rakan')}
                      </Text>
                    </View>
                  ) : (
                    <View className="gap-3">
                      {acceptedFriends.map((rec) => (
                        <View
                          key={rec.id}
                          className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3.5"
                        >
                          <View className="flex-row items-center justify-between gap-2.5 mb-2.5">
                            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                              {renderAvatar(
                                rec.friend.avatarUrl,
                                rec.friend.fullName,
                                rec.friend.email
                              )}
                              <View className="flex-1 min-w-0">
                                <Text
                                  numberOfLines={1}
                                  className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                                >
                                  {rec.friend.fullName ||
                                    rec.friend.email ||
                                    'Friend'}
                                </Text>
                                {rec.friend.email ? (
                                  <Text
                                    numberOfLines={1}
                                    className="text-[12px] text-zinc-500 dark:text-zinc-400"
                                  >
                                    {rec.friend.email}
                                  </Text>
                                ) : null}
                              </View>
                            </View>

                            <Pressable
                              onPress={() => void handleOpenStalk(rec)}
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5] flex-row items-center gap-1.5"
                            >
                              <Eye
                                size={13}
                                color={isDark ? '#0A0A0B' : '#FFFFFF'}
                              />
                              <Text className="text-[12.5px] font-semibold text-white dark:text-[#0A0A0B]">
                                {pick('View', 'Lihat')}
                              </Text>
                            </Pressable>
                          </View>

                          {/* What I share with this friend */}
                          <Text className="text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                            {pick(
                              'Share my modules (read-only):',
                              'Kongsi modul saya (baca sahaja):'
                            )}
                          </Text>
                          <View className="flex-row gap-1.5">
                            {(
                              [
                                { key: 'tasks' as const, label: pick('Tasks', 'Tugasan') },
                                { key: 'finance' as const, label: pick('Finance', 'Kewangan') },
                                { key: 'notes' as const, label: pick('Notes', 'Nota') },
                              ] as const
                            ).map((m) => {
                              const enabled = rec.myShares[m.key];
                              return (
                                <Pressable
                                  key={m.key}
                                  onPress={() =>
                                    void handleToggleMyShare(rec, m.key)
                                  }
                                  className={`flex-1 py-1.5 rounded-lg border items-center flex-row justify-center gap-1 ${
                                    enabled
                                      ? 'bg-emerald-500/15 border-emerald-500/35'
                                      : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-[#2A2A30]'
                                  }`}
                                >
                                  {enabled ? (
                                    <Check
                                      size={11}
                                      color="#10B981"
                                      strokeWidth={2.5}
                                    />
                                  ) : null}
                                  <Text
                                    className={`text-[12px] font-medium ${
                                      enabled
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-zinc-500 dark:text-zinc-400'
                                    }`}
                                  >
                                    {m.label}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ) : activeTab === 'requests' ? (
                <View className="gap-3">
                  {incomingRequests.length === 0 &&
                  outgoingRequests.length === 0 ? (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-5 items-center">
                      <Text className="text-[14.5px] font-medium text-zinc-700 dark:text-zinc-300">
                        {pick('No pending requests', 'Tiada permintaan rakan')}
                      </Text>
                    </View>
                  ) : null}

                  {incomingRequests.map((req) => (
                    <View
                      key={req.id}
                      className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3.5 flex-row items-center justify-between gap-2.5"
                    >
                      <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                        {renderAvatar(
                          req.friend.avatarUrl,
                          req.friend.fullName,
                          req.friend.email
                        )}
                        <View className="flex-1 min-w-0">
                          <Text
                            numberOfLines={1}
                            className="text-[14px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                          >
                            {req.friend.fullName || req.friend.email || 'User'}
                          </Text>
                          <Text className="text-[12px] text-zinc-500">
                            {req.friend.email}
                          </Text>
                        </View>
                      </View>
                      <View className="flex-row items-center gap-1.5">
                        <Pressable
                          disabled={busy}
                          onPress={() => void handleRespond(req.id, 'accepted')}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600"
                        >
                          <Text className="text-[12px] font-semibold text-white">
                            {pick('Accept', 'Terima')}
                          </Text>
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => void handleRespond(req.id, 'declined')}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                        >
                          <Text className="text-[12px] font-medium text-zinc-700 dark:text-zinc-300">
                            {pick('Decline', 'Tolak')}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}

                  {outgoingRequests.map((req) => (
                    <View
                      key={req.id}
                      className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3.5 flex-row items-center justify-between gap-2.5"
                    >
                      <View className="flex-1 min-w-0">
                        <Text
                          numberOfLines={1}
                          className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                        >
                          {req.friend.fullName || req.friend.email || 'User'}
                        </Text>
                        <Text className="text-[12px] text-zinc-500">
                          {pick('Pending acceptance', 'Menunggu pengesahan')}
                        </Text>
                      </View>
                      <Pressable
                        disabled={busy}
                        onPress={() =>
                          void friendsService
                            .removeFriendship(req.id)
                            .then(loadAll)
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                      >
                        <Text className="text-[12px] font-medium text-zinc-700 dark:text-zinc-300">
                          {pick('Cancel', 'Batal')}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : (
                /* TOGETHER (SHARED SPACES UP TO 5 PEOPLE) */
                <View>
                  {showCreateSpace ? (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3.5 mb-3 gap-2.5">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-[14px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          {pick('New Shared Group (Max 5)', 'Kumpulan Baharu (Maks 5)')}
                        </Text>
                        <Pressable onPress={() => setShowCreateSpace(false)}>
                          <X size={16} color={colors.icon} />
                        </Pressable>
                      </View>
                      <TextInput
                        placeholderTextColor={colors.placeholder}
                        value={newSpaceName}
                        onChangeText={setNewSpaceName}
                        placeholder={pick('e.g., Family Budget, Trip Plan', 'cth., Bajet Keluarga, Percutian')}
                        className="bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A30] rounded-lg px-3 py-2 text-[14px] text-zinc-900 dark:text-[#F4F4F5]"
                      />
                      {acceptedFriends.length > 0 ? (
                        <View className="flex-row flex-wrap gap-1.5">
                          {acceptedFriends.map((f) => {
                            const selected = selectedMemberIds.includes(
                              f.friend.id
                            );
                            return (
                              <Pressable
                                key={f.id}
                                onPress={() => {
                                  setSelectedMemberIds((prev) => {
                                    if (prev.includes(f.friend.id)) {
                                      return prev.filter(
                                        (id) => id !== f.friend.id
                                      );
                                    }
                                    if (prev.length >= 4) return prev;
                                    return [...prev, f.friend.id];
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-lg border ${
                                  selected
                                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                                    : 'bg-white dark:bg-[#18181C] border-zinc-200 dark:border-[#2A2A30]'
                                }`}
                              >
                                <Text
                                  className={`text-[12.5px] font-medium ${
                                    selected
                                      ? 'text-white dark:text-[#0A0A0B]'
                                      : 'text-zinc-700 dark:text-zinc-300'
                                  }`}
                                >
                                  {f.friend.fullName ||
                                    f.friend.email?.split('@')[0] ||
                                    'Friend'}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}
                      <Pressable
                        disabled={busy}
                        onPress={() => void handleCreateSpace()}
                        className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-2.5 items-center"
                      >
                        <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                          {pick('Create Group', 'Cipta Kumpulan')}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => setShowCreateSpace(true)}
                      className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-xl py-2.5 px-4 flex-row items-center justify-center gap-1.5 mb-3"
                    >
                      <Plus size={15} color={isDark ? '#0A0A0B' : '#FFFFFF'} />
                      <Text className="text-[13.5px] font-semibold text-white dark:text-[#0A0A0B]">
                        {pick(
                          'New Group (Tasks, Finance & Notes · Max 5)',
                          'Kumpulan Baharu (Tugasan, Kewangan & Nota · Maks 5)'
                        )}
                      </Text>
                    </Pressable>
                  )}

                  {spaces.length === 0 ? (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-5 items-center">
                      <Text className="text-[14.5px] font-medium text-zinc-700 dark:text-zinc-300 text-center">
                        {pick(
                          'No shared groups yet. Create one to collaborate with up to 5 people.',
                          'Belum ada kumpulan bersama. Cipta satu untuk bekerjasama sehingga 5 orang.'
                        )}
                      </Text>
                    </View>
                  ) : (
                    <View className="gap-2.5">
                      {spaces.map((sp) => (
                        <Pressable
                          key={sp.id}
                          onPress={() => void handleOpenSpace(sp)}
                          className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-3 flex-row items-center justify-between"
                        >
                          <View className="flex-1 min-w-0 pr-2">
                            <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                              {sp.name}
                            </Text>
                            <Text className="text-[12.5px] text-zinc-500 mt-0.5">
                              {sp.members.length} / 5{' '}
                              {pick('members', 'ahli')}
                            </Text>
                          </View>
                          <ChevronRight size={16} color={colors.icon} />
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              )}
            </>
          )}
        </View>
      )}
    </FormModal>
  );
}
