import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  FileUp,
  LogOut,
  Menu,
  Upload,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { BolehBossLogo } from './BolehBossLogo';
import { FormModal } from './FormModal';
import { LeftSideDrawer } from './LeftSideDrawer';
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
  const { colors } = useThemeColors();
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
  const authEmail = useAppStore((s) => s.authEmail);
  const isCloudConnected = useAppStore((s) => s.isCloudConnected);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const signInWithGoogleCloud = useAppStore((s) => s.signInWithGoogleCloud);
  const signInCloud = useAppStore((s) => s.signInCloud);
  const signUpCloud = useAppStore((s) => s.signUpCloud);
  const signOutCloud = useAppStore((s) => s.signOutCloud);
  const triggerSync = useAppStore((s) => s.triggerSync);
  const exportBackupJson = useAppStore((s) => s.exportBackupJson);
  const importBackupJson = useAppStore((s) => s.importBackupJson);

  const [modalVisible, setModalVisible] = useState(false);
  const [internalDrawerVisible, setInternalDrawerVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<BackupTab>('cloud');
  const pendingOpenBackupRef = useRef(false);
  const backupModalRequestTick = useModalBackdropStore(
    (s) => s.backupModalRequestTick
  );
  const lastBackupTickRef = useRef(backupModalRequestTick);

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
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudBusy, setCloudBusy] = useState<'google' | 'login' | 'signup' | 'sync' | 'logout' | null>(null);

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
        text: err instanceof Error ? err.message : 'Gagal log masuk dengan Google.',
      });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudLogin = async () => {
    setStatusMsg(null);
    if (!cloudEmail.trim() || !cloudPassword) {
      setStatusMsg({ type: 'error', text: 'Sila isi emel & kata laluan.' });
      return;
    }
    setCloudBusy('login');
    try {
      await signInCloud(cloudEmail, cloudPassword);
      setCloudPassword('');
      setStatusMsg({ type: 'success', text: 'Log masuk berjaya. Auto-sync aktif.' });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal log masuk.',
      });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudSignUp = async () => {
    setStatusMsg(null);
    if (!cloudEmail.trim() || cloudPassword.length < 6) {
      setStatusMsg({ type: 'error', text: 'Emel sah & kata laluan minimum 6 aksara.' });
      return;
    }
    setCloudBusy('signup');
    try {
      const msg = await signUpCloud(cloudEmail, cloudPassword);
      setCloudPassword('');
      setStatusMsg({ type: 'success', text: msg });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal daftar akaun.',
      });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudSyncNow = async () => {
    setStatusMsg(null);
    setCloudBusy('sync');
    try {
      await triggerSync();
      setStatusMsg({ type: 'success', text: 'Data berjaya disegerakkan.' });
    } catch {
      setStatusMsg({ type: 'error', text: 'Gagal menyegerakkan data.' });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudLogout = async () => {
    setStatusMsg(null);
    setCloudBusy('logout');
    try {
      await signOutCloud();
      setStatusMsg({ type: 'success', text: 'Log keluar berjaya.' });
    } finally {
      setCloudBusy(null);
    }
  };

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
          text: `Backup berjaya dimuat turun (${fileName}).`,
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
        text: 'Gagal mengeksport fail backup. Sila cuba semula.',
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
          text: 'Teks JSON backup berjaya disalin ke papan keratan.',
        });
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Gagal menyalin JSON. Sila gunakan butang Muat Turun (.json).',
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
          text: `Fail "${file.name}" dimuatkan. Tekan "Import & Ganti Data" untuk pulihkan.`,
        });
      };
      reader.onerror = () => {
        setStatusMsg({
          type: 'error',
          text: 'Gagal membaca fail yang dipilih.',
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
        text: 'Sila pilih fail .json atau tampal teks JSON backup terlebih dahulu.',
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
        text: `Import berjaya! ${summary.tasks} tugasan (${summary.taskFolders} folder), ${financeImported} rekod kewangan, dan ${summary.diaryEntries} nota telah dipulihkan.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengimport data. Pastikan format JSON sah.',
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
              accessibilityLabel="Buka menu"
              className="w-9 h-9 rounded-lg items-center justify-center active:bg-zinc-200/70 dark:active:bg-[#1C1C1F] shrink-0"
            >
              <Menu size={22} color={colors.icon} strokeWidth={2} />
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
                  Setting
                </Text>
              </View>

              {/* Backup & Sync Button */}
              <Pressable
                onPress={() => {
                  pendingOpenBackupRef.current = true;
                  setDrawerOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel="Backup dan Pulih Data"
                className="flex-row items-center justify-between px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] active:bg-zinc-100 dark:active:bg-[#1C1C1F]"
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
                        ? authEmail || 'Cloud Sync aktif'
                        : 'Cloud Sync & Fail (.json)'}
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
      <FormModal
        visible={modalVisible}
        title="Sync & Backup Data"
        onClose={() => setModalVisible(false)}
      >
        {/* Current Data Summary */}
        <View className="flex-row gap-2 mb-3.5">
          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Tugasan
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {tasks.length} · {taskFolders.length} folder
            </Text>
          </View>

          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Kewangan
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {financeTotalCount} rekod
            </Text>
          </View>

          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Nota
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {diaryEntries.length} nota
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
              Fail (.json)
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
              <View className="rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3.5 py-3 mb-4">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1 min-w-0">
                    <View className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <Text
                      numberOfLines={1}
                      className="text-xs font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
                    >
                      {authEmail || 'Akaun Disambung'}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => void handleCloudLogout()}
                    disabled={cloudBusy !== null}
                    className="flex-row items-center gap-1 px-2 py-1 rounded-md bg-zinc-200/70 dark:bg-[#1C1C1F]"
                  >
                    <LogOut size={11} color={colors.iconStrong} />
                    <Text className="text-[10.5px] font-medium text-zinc-700 dark:text-zinc-300">
                      Keluar
                    </Text>
                  </Pressable>
                </View>

                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1.5"
                >
                  {lastSyncedAt
                    ? `Realtime aktif · Sync: ${formatDisplayDateTime(lastSyncedAt)}`
                    : 'Realtime aktif'}
                </Text>
              </View>

              <Pressable
                onPress={() => void handleCloudSyncNow()}
                disabled={cloudBusy !== null}
                className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 px-4 flex-row items-center justify-center gap-2"
              >
                {cloudBusy === 'sync' ? (
                  <ActivityIndicator size="small" color="#0A0A0B" />
                ) : (
                  <CloudUpload size={15} color="#0A0A0B" strokeWidth={2.1} />
                )}
                <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                  {cloudBusy === 'sync' ? 'Menyegerakkan...' : 'Sync Sekarang'}
                </Text>
              </Pressable>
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
                    ? 'Menyambung Google...'
                    : 'Log Masuk dengan Google'}
                </Text>
              </Pressable>

              <View className="flex-row items-center gap-2.5 mb-3.5">
                <View className="flex-1 h-[1px] bg-black/10 dark:bg-white/10" />
                <Text className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
                  atau emel
                </Text>
                <View className="flex-1 h-[1px] bg-black/10 dark:bg-white/10" />
              </View>

              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Emel
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={cloudEmail}
                onChangeText={setCloudEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="nama@emel.com"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kata Laluan
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={cloudPassword}
                onChangeText={setCloudPassword}
                secureTextEntry
                autoCapitalize="none"
                placeholder="••••••••"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13px] text-zinc-900 dark:text-[#F4F4F5] mb-4"
              />

              <View className="flex-row gap-2 mb-3">
                <Pressable
                  onPress={() => void handleCloudLogin()}
                  disabled={cloudBusy !== null}
                  className="flex-1 bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center justify-center"
                >
                  {cloudBusy === 'login' ? (
                    <ActivityIndicator size="small" color="#0A0A0B" />
                  ) : (
                    <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                      Log Masuk
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => void handleCloudSignUp()}
                  disabled={cloudBusy !== null}
                  className="flex-1 bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] rounded-lg py-3 items-center justify-center"
                >
                  {cloudBusy === 'signup' ? (
                    <ActivityIndicator size="small" color={colors.iconStrong} />
                  ) : (
                    <Text className="text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                      Daftar
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          )
        ) : (
          /* ================= TAB 2: FAIL (.JSON) ================= */
          <View>
            {/* Eksport Fail */}
            <View className="mb-4 pb-4 border-b border-black/5 dark:border-white/5">
              <Text className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mb-1">
                Eksport Fail Backup
              </Text>
              <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mb-3 leading-4">
                Simpan semua data ke fail `.json`.
              </Text>

              <View className="flex-row gap-2">
                <Pressable
                  onPress={() => void handleExportDownload()}
                  className="flex-1 bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-2.5 px-3 flex-row items-center justify-center gap-1.5"
                >
                  <Download size={14} color="#0A0A0B" strokeWidth={2.1} />
                  <Text className="text-xs font-semibold text-white dark:text-[#0A0A0B]">
                    {Platform.OS === 'web'
                      ? 'Muat Turun (.json)'
                      : 'Kongsi / Simpan Fail'}
                  </Text>
                </Pressable>

                {Platform.OS === 'web' ? (
                  <Pressable
                    onPress={() => void handleCopyJson()}
                    className="px-3 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] flex-row items-center justify-center gap-1.5"
                  >
                    <Copy size={13} color={colors.iconStrong} />
                    <Text className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                      Salin
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Import Fail */}
            <View>
              <Text className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5] mb-1">
                Import Fail Backup
              </Text>
              <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mb-3 leading-4">
                Pulihkan data daripada fail `.json`.
              </Text>

              {Platform.OS === 'web' ? (
                <Pressable
                  onPress={handlePickJsonFileWeb}
                  className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3 px-4 mb-2.5 flex-row items-center justify-center gap-2"
                >
                  <FileUp size={15} color={colors.iconStrong} />
                  <Text className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Pilih Fail Backup (.json)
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
                placeholder="Atau tampal (paste) teks JSON backup di sini..."
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[11.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3 min-h-[88px]"
              />

              <Pressable
                onPress={handleImportFile}
                className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-2.5 px-3 flex-row items-center justify-center gap-1.5"
              >
                <Upload size={14} color="#0A0A0B" strokeWidth={2.1} />
                <Text className="text-xs font-semibold text-white dark:text-[#0A0A0B]">
                  Import &amp; Ganti Data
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
