import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Platform,
  Pressable,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  FileUp,
  Globe,
  LogOut,
  Menu,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { BolehBossLogo } from './BolehBossLogo';
import { FormModal } from './FormModal';
import { FriendsModal } from './FriendsModal';
import { LeftSideDrawer } from './LeftSideDrawer';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n/useLanguage';
import { getSupabaseClient } from '../services/supabaseClient';
import { useAppStore } from '../store/useAppStore';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';
import { formatDisplayDateTime } from '../utils/formatters';
import { getLocalDateString } from '../utils/id';

interface SyncStatusHeaderProps {
  title: string;
  subtitle?: string;
  isRefreshing?: boolean;
  pullProgress?: number;
  fancyTitle?: boolean;
  showBackup?: boolean;
  /** Optional custom left hamburger (≡) button handler shown beside the header title */
  onMenuPress?: () => void;
  drawerVisible?: boolean;
  onDrawerVisibleChange?: (visible: boolean) => void;
  drawerTranslateX?: Animated.Value;
  isDrawerDragging?: boolean;
}

type BackupTab = 'cloud' | 'file';

export function SyncStatusHeader({
  title,
  subtitle,
  isRefreshing = false,
  pullProgress = 0,
  fancyTitle = false,
  showBackup = false,
  onMenuPress,
  drawerVisible: controlledDrawerVisible,
  onDrawerVisibleChange,
  drawerTranslateX,
  isDrawerDragging = false,
}: SyncStatusHeaderProps) {
  const { isDark, colors } = useThemeColors();
  const { language, currentOption, setLanguage, pick } = useLanguage();
  const { width, isDesktop, isTablet, iconSm } = useResponsive();
  const headerTitleSize = isDesktop
    ? 28
    : isTablet
    ? 27
    : width < 360
    ? 23
    : 26;
  const taskFolders = useAppStore((s) => s.taskFolders);
  const tasks = useAppStore((s) => s.tasks);
  const subscriptions = useAppStore((s) => s.subscriptions);
  const expenses = useAppStore((s) => s.expenses);
  const incomes = useAppStore((s) => s.incomes);
  const debts = useAppStore((s) => s.debts);
  const diaryEntries = useAppStore((s) => s.diaryEntries);
  const userId = useAppStore((s) => s.userId);
  const authEmail = useAppStore((s) => s.authEmail);
  const profileName = useAppStore((s) => s.profileName);
  const profileAvatarUrl = useAppStore((s) => s.profileAvatarUrl);
  const userPaidTier = useAppStore((s) => s.userPaidTier);
  const isCloudConnected = useAppStore((s) => s.isCloudConnected);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const signInWithGoogleCloud = useAppStore((s) => s.signInWithGoogleCloud);
  const signOutCloud = useAppStore((s) => s.signOutCloud);
  const updateUserProfile = useAppStore((s) => s.updateUserProfile);
  const exportBackupJson = useAppStore((s) => s.exportBackupJson);
  const importBackupJson = useAppStore((s) => s.importBackupJson);

  const [modalVisible, setModalVisible] = useState(false);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [friendsModalVisible, setFriendsModalVisible] = useState(false);
  const [pendingFriendReqCount, setPendingFriendReqCount] = useState(0);
  const [unseenGroupCount, setUnseenGroupCount] = useState(0);
  const [draftProfileName, setDraftProfileName] = useState('');
  const [draftAvatarUrl, setDraftAvatarUrl] = useState<string | null>(null);
  const [internalDrawerVisible, setInternalDrawerVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<BackupTab>('cloud');
  const pendingOpenBackupRef = useRef(false);
  const pendingOpenLanguageRef = useRef(false);
  const pendingOpenProfileRef = useRef(false);
  const pendingOpenFriendsRef = useRef(false);
  const backupModalRequestTick = useModalBackdropStore(
    (s) => s.backupModalRequestTick
  );
  const lastBackupTickRef = useRef(backupModalRequestTick);

  useEffect(() => {
    if (!showBackup || !isCloudConnected || !userId) {
      setPendingFriendReqCount(0);
      setUnseenGroupCount(0);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const seenKey = `myrutin_seen_spaces_${userId}`;

    const refreshNotifications = async () => {
      try {
        const [{ count: reqCount }, { data: memberRows }, seenRaw] =
          await Promise.all([
            supabase
              .from('friendships')
              .select('id', { count: 'exact', head: true })
              .eq('addressee_id', userId)
              .eq('status', 'pending'),
            supabase
              .from('shared_space_members')
              .select('space_id')
              .eq('user_id', userId)
              .eq('role', 'member'),
            AsyncStorage.getItem(seenKey),
          ]);

        setPendingFriendReqCount(reqCount ?? 0);

        const seenSet = new Set<string>(
          seenRaw ? (JSON.parse(seenRaw) as string[]) : []
        );
        const unseen = (memberRows ?? []).filter(
          (r: any) => r?.space_id && !seenSet.has(r.space_id)
        );
        setUnseenGroupCount(unseen.length);
      } catch {
        // ignore notification check errors
      }
    };

    void refreshNotifications();

    const channel = supabase
      .channel(`social-badges-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => void refreshNotifications()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shared_space_members' },
        () => void refreshNotifications()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [showBackup, isCloudConnected, userId, friendsModalVisible]);

  const markGroupsAsSeen = async () => {
    if (!isCloudConnected || !userId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    try {
      const { data } = await supabase
        .from('shared_space_members')
        .select('space_id')
        .eq('user_id', userId)
        .eq('role', 'member');
      const ids = (data ?? []).map((r: any) => r.space_id).filter(Boolean);
      await AsyncStorage.setItem(
        `myrutin_seen_spaces_${userId}`,
        JSON.stringify(ids)
      );
      setUnseenGroupCount(0);
    } catch {
      // ignore
    }
  };

  const hasSocialNotification =
    pendingFriendReqCount > 0 || unseenGroupCount > 0;

  useEffect(() => {
    if (!showBackup) return;
    if (backupModalRequestTick !== lastBackupTickRef.current) {
      lastBackupTickRef.current = backupModalRequestTick;
      setStatusMsg(null);
      setImportText('');
      setModalVisible(true);
    }
  }, [showBackup, backupModalRequestTick]);

  const isDrawerOpen = controlledDrawerVisible ?? internalDrawerVisible;
  const setDrawerOpen = (next: boolean) => {
    setInternalDrawerVisible(next);
    onDrawerVisibleChange?.(next);
  };

  // Supabase Cloud Sync state
  const [cloudBusy, setCloudBusy] = useState<'google' | 'logout' | null>(null);

  // Local file import state
  const [importText, setImportText] = useState('');

  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const financeTotalCount =
    incomes.length + subscriptions.length + expenses.length + debts.length;

  const handleCloudGoogleLogin = async () => {
    setStatusMsg(null);
    setCloudBusy('google');
    try {
      await signInWithGoogleCloud();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to sign in with Google.',
      });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudLogout = async () => {
    setStatusMsg(null);
    setCloudBusy('logout');
    try {
      await signOutCloud();
      setStatusMsg({ type: 'success', text: 'Signed out successfully.' });
    } finally {
      setCloudBusy(null);
    }
  };

  const openProfileModal = () => {
    setDraftProfileName(profileName);
    setDraftAvatarUrl(profileAvatarUrl);
    setProfileModalVisible(true);
  };

  const handlePickProfilePhoto = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (typeof asset.fileSize === 'number' && asset.fileSize > 3 * 1024 * 1024) {
          const msg = pick(
            'Profile photo must not exceed 3 MB.',
            'Gambar profil tidak boleh melebihi 3 MB.'
          );
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.alert(msg);
          } else {
            Alert.alert(pick('File Too Large', 'Saiz Fail Terlalu Besar'), msg);
          }
          return;
        }
        setDraftAvatarUrl(asset.uri);
      }
    } catch {
      // ignore cancelled picker
    }
  };

  const handleSaveProfile = () => {
    void updateUserProfile(draftProfileName, draftAvatarUrl);
    setProfileModalVisible(false);
  };

  const displayUserName =
    profileName.trim() ||
    (authEmail ? authEmail.split('@')[0] : '') ||
    pick('User Profile', 'Profil Pengguna');

  const userInitial = (displayUserName.trim().charAt(0) || 'U').toUpperCase();

  const handleOpenModal = () => {
    setStatusMsg(null);
    setImportText('');
    setModalVisible(true);
  };

  // --- File Export / Import Handlers ---
  const handleExportDownload = async () => {
    setStatusMsg(null);
    try {
      const json = exportBackupJson();
      const fileName = `appTracker-backup-${getLocalDateString()}.json`;

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setStatusMsg({
          type: 'success',
          text: `Backup downloaded successfully (${fileName}).`,
        });
      } else {
        await Share.share({
          title: fileName,
          message: json,
        });
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Failed to export backup file. Please try again.',
      });
    }
  };

  const handleCopyJson = async () => {
    setStatusMsg(null);
    try {
      const json = exportBackupJson();
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard
      ) {
        await navigator.clipboard.writeText(json);
        setStatusMsg({
          type: 'success',
          text: 'Backup JSON copied to clipboard.',
        });
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Failed to copy JSON. Please use the Download (.json) button.',
      });
    }
  };

  const handlePickJsonFileWeb = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    setStatusMsg(null);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const content = typeof reader.result === 'string' ? reader.result : '';
        setImportText(content);
        setStatusMsg({
          type: 'success',
          text: `File "${file.name}" loaded. Tap "Import & Replace Data" to restore.`,
        });
      };
      reader.onerror = () => {
        setStatusMsg({
          type: 'error',
          text: 'Failed to read selected file.',
        });
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handleImportFile = () => {
    if (!importText.trim()) {
      setStatusMsg({
        type: 'error',
        text: 'Please select a .json file or paste backup JSON text first.',
      });
      return;
    }

    try {
      const summary = importBackupJson(importText);
      const financeImported =
        summary.incomes +
        summary.subscriptions +
        summary.expenses +
        summary.debts;
      setImportText('');
      setStatusMsg({
        type: 'success',
        text: `Import successful! ${summary.tasks} tasks (${summary.taskFolders} folders), ${financeImported} finance records, and ${summary.diaryEntries} notes restored.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to import data. Make sure the JSON format is valid.',
      });
    }
  };

  return (
    <>
      <View className="relative z-40 py-3 md:py-3.5 bg-[#F7F7F8]/95 dark:bg-[#0A0A0B]/95 backdrop-blur-md md:border-b md:border-zinc-200/80 md:dark:border-[#242428]">
        <View
          style={{
            width: isDesktop ? '80%' : '100%',
            alignSelf: 'center',
          }}
          className="flex-row items-center gap-2.5 px-4 md:px-6 min-w-0"
        >
          {(showBackup && !isDesktop) || onMenuPress ? (
            <Pressable
              onPress={() => {
                if (onMenuPress) {
                  onMenuPress();
                } else {
                  setDrawerOpen(true);
                }
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Open menu"
              className="w-9 h-9 rounded-lg items-center justify-center active:bg-zinc-200/70 dark:active:bg-[#1C1C1F] shrink-0 relative"
            >
              <Menu size={22} color={colors.icon} strokeWidth={2} />
              {showBackup && hasSocialNotification ? (
                <View className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500" />
              ) : null}
            </Pressable>
          ) : null}

          {fancyTitle ? (
            <BolehBossLogo
              title={title}
              isRefreshing={isRefreshing}
              pullProgress={pullProgress}
            />
          ) : (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={{ fontSize: headerTitleSize }}
              className="font-bold tracking-tight text-zinc-900 dark:text-[#F4F4F5]"
            >
              {title}
            </Text>
          )}
        </View>
      </View>

      {showBackup ? (
        <LeftSideDrawer
          visible={isDrawerOpen}
          onClose={() => setDrawerOpen(false)}
          onDismissComplete={() => {
            if (pendingOpenBackupRef.current) {
              pendingOpenBackupRef.current = false;
              handleOpenModal();
            } else if (pendingOpenLanguageRef.current) {
              pendingOpenLanguageRef.current = false;
              setLanguageModalVisible(true);
            } else if (pendingOpenProfileRef.current) {
              pendingOpenProfileRef.current = false;
              openProfileModal();
            } else if (pendingOpenFriendsRef.current) {
              pendingOpenFriendsRef.current = false;
              setFriendsModalVisible(true);
              void markGroupsAsSeen();
            }
          }}
          externalTranslateX={drawerTranslateX}
          isExternalDragging={isDrawerDragging}
        >
          <View className="flex-1 px-4 justify-between">
            <View>
              {/* Drawer Header */}
              <View className="pb-4 mb-4 border-b border-black/5 dark:border-white/5">
                <Text className="text-[19px] font-bold tracking-tight text-zinc-900 dark:text-[#F4F4F5]">
                  {pick('Settings', 'Tetapan')}
                </Text>
              </View>

              {/* User Profile Card Button */}
              <Pressable
                onPress={() => {
                  pendingOpenProfileRef.current = true;
                  setDrawerOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={pick('User Profile', 'Profil Pengguna')}
                className="flex-row items-center justify-between px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] active:bg-zinc-100 dark:active:bg-[#1C1C1F] mb-3"
              >
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  <View className="relative shrink-0">
                    {profileAvatarUrl ? (
                      <Image
                        source={{ uri: profileAvatarUrl }}
                        className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-[#1C1C1F]"
                        resizeMode="cover"
                      />
                    ) : (
                      <View className="w-10 h-10 rounded-full bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center">
                        {profileName.trim() || authEmail ? (
                          <Text className="text-[15px] font-bold text-white dark:text-[#0A0A0B]">
                            {userInitial}
                          </Text>
                        ) : (
                          <User
                            size={18}
                            color={isDark ? '#0A0A0B' : '#FFFFFF'}
                            strokeWidth={2}
                          />
                        )}
                      </View>
                    )}
                    {isCloudConnected ? (
                      <View className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-[#101012]" />
                    ) : null}
                  </View>
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5">
                      <Text
                        numberOfLines={1}
                        className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5] shrink"
                      >
                        {displayUserName}
                      </Text>
                      <View
                        className={`px-1.5 py-0.5 rounded-md ${
                          userPaidTier === 'free'
                            ? 'bg-zinc-200/80 dark:bg-[#1C1C1F]'
                            : 'bg-amber-500/15 border border-amber-500/30'
                        }`}
                      >
                        <Text
                          className={`text-[10.5px] font-semibold uppercase ${
                            userPaidTier === 'free'
                              ? 'text-zinc-600 dark:text-zinc-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {userPaidTier}
                        </Text>
                      </View>
                    </View>
                    <Text
                      numberOfLines={1}
                      className="text-[12.5px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                    >
                      {isCloudConnected
                        ? authEmail || pick('Connected account', 'Akaun disambungkan')
                        : pick('Tap to edit profile', 'Tekan untuk sunting profil')}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={16} color={colors.icon} />
              </Pressable>

              {/* Backup & Sync Button */}
              <Pressable
                onPress={() => {
                  pendingOpenBackupRef.current = true;
                  setDrawerOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={pick('Backup and Restore Data', 'Backup dan Pulih Data')}
                className="flex-row items-center justify-between px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] active:bg-zinc-100 dark:active:bg-[#1C1C1F] mb-3"
              >
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  <View className="w-9 h-9 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F] items-center justify-center shrink-0">
                    <Cloud
                      size={18}
                      color={isCloudConnected ? colors.success : colors.iconStrong}
                      strokeWidth={1.9}
                    />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                      {isCloudConnected ? 'Synced' : 'Backup'}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-[12.5px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                    >
                      {isCloudConnected
                        ? authEmail || pick('Cloud Sync active', 'Cloud Sync aktif')
                        : pick('Cloud Sync & File (.json)', 'Cloud Sync & Fail (.json)')}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={16} color={colors.icon} />
              </Pressable>

              {/* Friends & Together Button */}
              <Pressable
                onPress={() => {
                  pendingOpenFriendsRef.current = true;
                  setDrawerOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={pick('Friends & Together', 'Rakan & Bersama')}
                className="flex-row items-center justify-between px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] active:bg-zinc-100 dark:active:bg-[#1C1C1F] mb-3"
              >
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  <View className="w-9 h-9 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F] items-center justify-center shrink-0">
                    <Users size={18} color={colors.iconStrong} strokeWidth={1.9} />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                      {pick('Friends', 'Rakan')}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-[12.5px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                    >
                      {pick(
                        'Share modules & collaborate (up to 5)',
                        'Kongsi modul & kerjasama (hingga 5 orang)'
                      )}
                    </Text>
                  </View>
                </View>
                <View className="flex-row items-center gap-2 shrink-0">
                  {hasSocialNotification ? (
                    <View className="w-2 h-2 rounded-full bg-red-500" />
                  ) : null}
                  <ChevronRight size={16} color={colors.icon} />
                </View>
              </Pressable>

              {/* Language Selector Button */}
              <Pressable
                onPress={() => {
                  pendingOpenLanguageRef.current = true;
                  setDrawerOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={pick('Switch language', 'Tukar bahasa')}
                className="flex-row items-center justify-between px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] active:bg-zinc-100 dark:active:bg-[#1C1C1F]"
              >
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  <View className="w-9 h-9 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F] items-center justify-center shrink-0">
                    <Globe size={18} color={colors.iconStrong} strokeWidth={1.9} />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                      {pick('Language', 'Bahasa')}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-[12.5px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                    >
                      {currentOption.nativeName}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={16} color={colors.icon} />
              </Pressable>
            </View>
          </View>
        </LeftSideDrawer>
      ) : null}

      {showBackup ? (
        <FriendsModal
          visible={friendsModalVisible}
          onClose={() => setFriendsModalVisible(false)}
          onRequestSignIn={handleOpenModal}
        />
      ) : null}

      {showBackup ? (
        <FormModal
          visible={profileModalVisible}
          title={pick('User Profile', 'Profil Pengguna')}
          onClose={() => setProfileModalVisible(false)}
          onSave={handleSaveProfile}
          fullHeight={false}
        >
          <View className="items-center mb-4">
            <Pressable
              onPress={() => void handlePickProfilePhoto()}
              className="relative"
            >
              {draftAvatarUrl ? (
                <Image
                  source={{ uri: draftAvatarUrl }}
                  className="w-20 h-20 rounded-full bg-zinc-200 dark:bg-[#1C1C1F]"
                  resizeMode="cover"
                />
              ) : (
                <View className="w-20 h-20 rounded-full bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center">
                  {draftProfileName.trim() || authEmail ? (
                    <Text className="text-[28px] font-bold text-white dark:text-[#0A0A0B]">
                      {(
                        draftProfileName.trim().charAt(0) ||
                        authEmail?.charAt(0) ||
                        'U'
                      ).toUpperCase()}
                    </Text>
                  ) : (
                    <User
                      size={32}
                      color={isDark ? '#0A0A0B' : '#FFFFFF'}
                      strokeWidth={1.9}
                    />
                  )}
                </View>
              )}
              <View className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-white dark:bg-[#222227] border border-zinc-200 dark:border-[#32323A] items-center justify-center">
                <Camera size={13} color={colors.iconStrong} />
              </View>
            </Pressable>

            <View className="flex-row items-center gap-2 mt-2.5">
              <Pressable
                onPress={() => void handlePickProfilePhoto()}
                className="px-3 py-1 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]"
              >
                <Text className="text-[12.5px] font-medium text-zinc-700 dark:text-zinc-300">
                  {pick('Change Photo', 'Tukar Gambar')}
                </Text>
              </Pressable>
              {draftAvatarUrl ? (
                <Pressable
                  onPress={() => setDraftAvatarUrl(null)}
                  className="p-1.5 rounded-lg bg-red-500/10"
                >
                  <Trash2 size={13} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
          </View>

          <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
            {pick('Display Name', 'Nama Paparan')}
          </Text>
          <TextInput
            placeholderTextColor={colors.placeholder}
            value={draftProfileName}
            onChangeText={setDraftProfileName}
            placeholder={pick('Enter your name', 'Masukkan nama anda')}
            className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3.5"
          />

          <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
            {pick('Plan', 'Pelan')}
          </Text>
          <View className="rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3.5 py-2.5 flex-row items-center justify-between mb-3.5">
            <Text className="text-[14.5px] font-medium text-zinc-900 dark:text-[#F4F4F5] capitalize">
              {userPaidTier}
            </Text>
            <View
              className={`px-2 py-0.5 rounded-md ${
                userPaidTier === 'free'
                  ? 'bg-zinc-200/80 dark:bg-[#1C1C1F]'
                  : 'bg-amber-500/15 border border-amber-500/30'
              }`}
            >
              <Text
                className={`text-[11px] font-semibold uppercase ${
                  userPaidTier === 'free'
                    ? 'text-zinc-600 dark:text-zinc-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {userPaidTier}
              </Text>
            </View>
          </View>

          <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
            {pick('Account', 'Akaun')}
          </Text>
          <View className="rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3.5 py-3 flex-row items-center justify-between gap-2 mb-1">
            <View className="flex-row items-center gap-2 flex-1 min-w-0">
              <View
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isCloudConnected ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
              <Text
                numberOfLines={1}
                className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
              >
                {isCloudConnected
                  ? authEmail || pick('Google Connected', 'Google Disambungkan')
                  : pick('Local Account (Not signed in)', 'Akaun Tempatan (Belum log masuk)')}
              </Text>
            </View>

            {isCloudConnected ? (
              <Pressable
                onPress={() => {
                  void handleCloudLogout();
                  setProfileModalVisible(false);
                }}
                className="flex-row items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-200/70 dark:bg-[#1C1C1F]"
              >
                <LogOut size={11} color={colors.iconStrong} />
                <Text className="text-[11.5px] font-medium text-zinc-700 dark:text-zinc-300">
                  {pick('Sign Out', 'Log Keluar')}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  setProfileModalVisible(false);
                  handleOpenModal();
                }}
                className="px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-[#F4F4F5]"
              >
                <Text className="text-[11.5px] font-semibold text-white dark:text-[#0A0A0B]">
                  {pick('Sign In', 'Log Masuk')}
                </Text>
              </Pressable>
            )}
          </View>
        </FormModal>
      ) : null}

      {showBackup ? (
        <FormModal
          visible={languageModalVisible}
          title={pick('Language', 'Bahasa')}
          onClose={() => setLanguageModalVisible(false)}
          fullHeight={false}
        >
          <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl overflow-hidden">
            {LANGUAGE_OPTIONS.map((opt, idx) => {
              const active = language === opt.code;
              return (
                <Pressable
                  key={opt.code}
                  onPress={() => {
                    setLanguage(opt.code);
                    setLanguageModalVisible(false);
                  }}
                  className={`px-3.5 py-3 flex-row items-center justify-between gap-3 ${
                    idx > 0 ? 'border-t border-black/5 dark:border-white/5' : ''
                  } ${active ? 'bg-zinc-900 dark:bg-[#F4F4F5]' : ''}`}
                >
                  <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                    <Text
                      className={`text-[15px] ${
                        active
                          ? 'font-semibold text-white dark:text-[#0A0A0B]'
                          : 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                      }`}
                    >
                      {opt.nativeName}
                    </Text>
                    {opt.name !== opt.nativeName ? (
                      <Text
                        className={`text-[12.5px] ${
                          active
                            ? 'text-zinc-300 dark:text-zinc-600'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {opt.name}
                      </Text>
                    ) : null}
                  </View>
                  {active ? (
                    <Check size={16} color="#10B981" strokeWidth={2.5} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </FormModal>
      ) : null}

      {showBackup ? (
      <FormModal
        visible={modalVisible}
        title="Sync & Backup Data"
        onClose={() => setModalVisible(false)}
      >
        {/* Current Data Summary */}
        <View className="flex-row gap-2 mb-3.5">
          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Tasks
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {tasks.length} · {taskFolders.length} folders
            </Text>
          </View>

          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Finance
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {financeTotalCount} records
            </Text>
          </View>

          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Notes
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {diaryEntries.length} notes
            </Text>
          </View>
        </View>

        {/* Mode Switcher: Cloud Sync | Fail (.json) */}
        <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] mb-4">
          <Pressable
            onPress={() => {
              setActiveTab('cloud');
              setStatusMsg(null);
            }}
            className={`flex-1 py-2 rounded-lg items-center justify-center ${
              activeTab === 'cloud'
                ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                : ''
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                activeTab === 'cloud'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Cloud Sync
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setActiveTab('file');
              setStatusMsg(null);
            }}
            className={`flex-1 py-2 rounded-lg items-center justify-center ${
              activeTab === 'file'
                ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                : ''
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                activeTab === 'file'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              File (.json)
            </Text>
          </Pressable>
        </View>

        {/* Status Banner */}
        {statusMsg ? (
          <View
            className={`rounded-xl px-3.5 py-2.5 mb-4 border flex-row items-start gap-2 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25'
                : 'bg-red-500/10 border-red-500/25'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 size={15} color={colors.success} />
            ) : null}
            <Text
              className={`text-xs flex-1 leading-4 ${
                statusMsg.type === 'success'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {statusMsg.text}
            </Text>
          </View>
        ) : null}

        {activeTab === 'cloud' ? (
          /* ================= TAB 0: SUPABASE CLOUD SYNC ================= */
          isCloudConnected ? (
            <View>
              <View className="rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3.5 py-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1 min-w-0">
                    <View className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <Text
                      numberOfLines={1}
                      className="text-xs font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
                    >
                      {authEmail || 'Account Connected'}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => void handleCloudLogout()}
                    disabled={cloudBusy !== null}
                    className="flex-row items-center gap-1 px-2 py-1 rounded-md bg-zinc-200/70 dark:bg-[#1C1C1F]"
                  >
                    <LogOut size={11} color={colors.iconStrong} />
                    <Text className="text-[10.5px] font-medium text-zinc-700 dark:text-zinc-300">
                      Sign Out
                    </Text>
                  </Pressable>
                </View>

                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1.5"
                >
                  {lastSyncedAt
                    ? `Realtime active · Synced: ${formatDisplayDateTime(lastSyncedAt)}`
                    : 'Realtime active'}
                </Text>
              </View>
            </View>
          ) : (
            <View>
              <Pressable
                onPress={() => void handleCloudGoogleLogin()}
                disabled={cloudBusy !== null}
                className="bg-white dark:bg-[#1C1C20] border border-zinc-200 dark:border-[#2E2E36] rounded-lg py-3 px-4 flex-row items-center justify-center gap-2.5 mb-3.5"
              >
                {cloudBusy === 'google' ? (
                  <ActivityIndicator size="small" color={colors.iconStrong} />
                ) : (
                  <Svg width={16} height={16} viewBox="0 0 24 24">
                    <Path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <Path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <Path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                    />
                    <Path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </Svg>
                )}
                <Text className="text-[13px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  {cloudBusy === 'google'
                    ? 'Connecting Google...'
                    : 'Sign in with Google'}
                </Text>
              </Pressable>
            </View>
          )
        ) : (
          /* ================= TAB 2: FILE (.JSON) ================= */
          <View>
            {/* Export File */}
            <View className="mb-4 pb-4 border-b border-black/5 dark:border-white/5">
              <Text className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mb-1">
                Export Backup File
              </Text>
              <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mb-3 leading-4">
                Save all data to a `.json` file.
              </Text>

              <View className="flex-row gap-2">
                <Pressable
                  onPress={() => void handleExportDownload()}
                  className="flex-1 bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-2.5 px-3 flex-row items-center justify-center gap-1.5"
                >
                  <Download size={14} color="#0A0A0B" strokeWidth={2.1} />
                  <Text className="text-xs font-semibold text-white dark:text-[#0A0A0B]">
                    {Platform.OS === 'web'
                      ? 'Download (.json)'
                      : 'Share / Save File'}
                  </Text>
                </Pressable>

                {Platform.OS === 'web' ? (
                  <Pressable
                    onPress={() => void handleCopyJson()}
                    className="px-3 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] flex-row items-center justify-center gap-1.5"
                  >
                    <Copy size={13} color={colors.iconStrong} />
                    <Text className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                      Copy
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Import File */}
            <View>
              <Text className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mb-1">
                Import Backup File
              </Text>
              <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mb-3 leading-4">
                Restore data from a `.json` file.
              </Text>

              {Platform.OS === 'web' ? (
                <Pressable
                  onPress={handlePickJsonFileWeb}
                  className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3 px-4 mb-2.5 flex-row items-center justify-center gap-2"
                >
                  <FileUp size={15} color={colors.iconStrong} />
                  <Text className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Choose Backup File (.json)
                  </Text>
                </Pressable>
              ) : null}

              <TextInput
                placeholderTextColor={colors.placeholder}
                value={importText}
                onChangeText={setImportText}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="Or paste backup JSON text here..."
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[11.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3 min-h-[88px]"
              />

              <Pressable
                onPress={handleImportFile}
                className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-2.5 px-3 flex-row items-center justify-center gap-1.5"
              >
                <Upload size={14} color="#0A0A0B" strokeWidth={2.1} />
                <Text className="text-xs font-semibold text-white dark:text-[#0A0A0B]">
                  Import &amp; Replace Data
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </FormModal>
      ) : null}
    </>
  );
}
