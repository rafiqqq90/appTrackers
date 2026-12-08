import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  FileUp,
  LogOut,
  Upload,
} from 'lucide-react-native';
import { FormModal } from './FormModal';
import {
  downloadBackupFromDrive,
  findDriveBackupFile,
  getSavedGoogleClientId,
  saveGoogleClientId,
  signInWithGoogleDrive,
  uploadBackupToDrive,
  type DriveAuthSession,
  type DriveFileMeta,
} from '../services/googleDriveService';
import { useAppStore } from '../store/useAppStore';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';
import { formatDisplayDateTime } from '../utils/formatters';
import { getLocalDateString } from '../utils/id';

interface SyncStatusHeaderProps {
  title: string;
  subtitle?: string;
}

type BackupTab = 'drive' | 'file';

export function SyncStatusHeader({ title, subtitle }: SyncStatusHeaderProps) {
  const { colors } = useThemeColors();
  const { iconSm } = useResponsive();
  const taskFolders = useAppStore((s) => s.taskFolders);
  const tasks = useAppStore((s) => s.tasks);
  const subscriptions = useAppStore((s) => s.subscriptions);
  const expenses = useAppStore((s) => s.expenses);
  const incomes = useAppStore((s) => s.incomes);
  const debts = useAppStore((s) => s.debts);
  const diaryEntries = useAppStore((s) => s.diaryEntries);
  const exportBackupJson = useAppStore((s) => s.exportBackupJson);
  const importBackupJson = useAppStore((s) => s.importBackupJson);

  const [modalVisible, setModalVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<BackupTab>('drive');

  // Google Drive state
  const [clientId, setClientId] = useState(() => getSavedGoogleClientId());
  const [session, setSession] = useState<DriveAuthSession | null>(null);
  const [driveFile, setDriveFile] = useState<DriveFileMeta | null>(null);
  const [busyAction, setBusyAction] = useState<
    'connect' | 'backup' | 'restore' | null
  >(null);

  // Local file import state
  const [importText, setImportText] = useState('');

  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const financeTotalCount =
    incomes.length + subscriptions.length + expenses.length + debts.length;

  const isSessionValid = Boolean(session && session.expiresAt > Date.now() + 30_000);

  const handleOpenModal = () => {
    setStatusMsg(null);
    setImportText('');
    if (!clientId) {
      setClientId(getSavedGoogleClientId());
    }
    setModalVisible(true);
  };

  // --- Google Drive Handlers ---
  const handleConnectDrive = async () => {
    setStatusMsg(null);
    setBusyAction('connect');
    try {
      saveGoogleClientId(clientId);
      const nextSession = await signInWithGoogleDrive(clientId);
      setSession(nextSession);

      const existingFile = await findDriveBackupFile(nextSession.accessToken);
      setDriveFile(existingFile);

      setStatusMsg({
        type: 'success',
        text: nextSession.email
          ? `Berjaya disambung ke Google Drive (${nextSession.email}).`
          : 'Berjaya disambung ke Google Drive.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyambung ke Google Drive.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = () => {
    setSession(null);
    setDriveFile(null);
    setStatusMsg(null);
  };

  const handleBackupToDrive = async () => {
    if (!session || !isSessionValid) {
      setStatusMsg({
        type: 'error',
        text: 'Sesi Google Drive telah tamat. Sila sambung semula.',
      });
      setSession(null);
      return;
    }

    setStatusMsg(null);
    setBusyAction('backup');
    try {
      const json = exportBackupJson();
      const uploaded = await uploadBackupToDrive(session.accessToken, json);
      setDriveFile(uploaded);
      setStatusMsg({
        type: 'success',
        text: `Semua data Tugasan, Kewangan & Diari berjaya dibackup ke Google Drive (${uploaded.name}).`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memuat naik backup ke Google Drive.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreFromDrive = async () => {
    if (!session || !isSessionValid) {
      setStatusMsg({
        type: 'error',
        text: 'Sesi Google Drive telah tamat. Sila sambung semula.',
      });
      setSession(null);
      return;
    }

    setStatusMsg(null);
    setBusyAction('restore');
    try {
      const { file, json } = await downloadBackupFromDrive(session.accessToken);
      const summary = importBackupJson(json);
      setDriveFile(file);
      const financeImported =
        summary.incomes +
        summary.subscriptions +
        summary.expenses +
        summary.debts;
      setStatusMsg({
        type: 'success',
        text: `Pulih berjaya! ${summary.tasks} tugasan (${summary.taskFolders} folder), ${financeImported} rekod kewangan, dan ${summary.diaryEntries} catatan diari telah dipulihkan dari Google Drive.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memulihkan data dari Google Drive.',
      });
    } finally {
      setBusyAction(null);
    }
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
        text: `Import berjaya! ${summary.tasks} tugasan (${summary.taskFolders} folder), ${financeImported} rekod kewangan, dan ${summary.diaryEntries} catatan diari telah dipulihkan.`,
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
      <View className="relative z-40 flex-row items-center justify-between px-4 md:px-6 py-3 md:py-3.5 bg-[#F7F7F8]/95 dark:bg-[#0A0A0B]/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-[#242428]">
        <View className="flex-row items-baseline gap-2.5 flex-1 pr-3 min-w-0">
          <Text
            numberOfLines={1}
            className="text-[18px] md:text-[20px] lg:text-[22px] font-semibold tracking-tight text-zinc-900 dark:text-[#F4F4F5]"
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              className="text-xs md:text-[13px] font-mono tabular-nums text-zinc-500 dark:text-zinc-500 shrink"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <Pressable
          onPress={handleOpenModal}
          accessibilityRole="button"
          accessibilityLabel="Backup dan Pulih Data"
          className="flex-row items-center gap-1.5 px-3 md:px-3.5 h-8 md:h-9 rounded-lg border border-zinc-200 dark:border-[#242428] bg-white dark:bg-[#141416]"
        >
          <Cloud
            size={iconSm}
            color={isSessionValid ? colors.success : colors.iconStrong}
            strokeWidth={1.9}
          />
          <Text className="text-xs md:text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
            Backup
          </Text>
        </Pressable>
      </View>

      <FormModal
        visible={modalVisible}
        title="Backup & Pulih Data"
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
              className="text-xs font-mono font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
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
              className="text-xs font-mono font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {financeTotalCount} rekod
            </Text>
          </View>

          <View className="flex-1 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3 py-2">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Diari
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-xs font-mono font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {diaryEntries.length} catatan
            </Text>
          </View>
        </View>

        {/* Mode Switcher: Google Drive | Fail (.json) */}
        <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] mb-4">
          <Pressable
            onPress={() => {
              setActiveTab('drive');
              setStatusMsg(null);
            }}
            className={`flex-1 py-2 rounded-lg items-center justify-center ${
              activeTab === 'drive'
                ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                : ''
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                activeTab === 'drive'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Google Drive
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

        {activeTab === 'drive' ? (
          /* ================= TAB 1: GOOGLE DRIVE ================= */
          !isSessionValid ? (
            <View>
              <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Google OAuth Client ID
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={clientId}
                onChangeText={setClientId}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="xxxxxxxxxx.apps.googleusercontent.com"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-xs font-mono text-zinc-900 dark:text-[#F4F4F5] mb-2"
              />
              <Text className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-4 mb-4">
                Dapatkan Client ID percuma di Google Cloud Console (aktifkan Google Drive API &amp; tambah URL aplikasi pada Authorized JavaScript origins).
              </Text>

              <Pressable
                onPress={() => void handleConnectDrive()}
                disabled={busyAction !== null}
                className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 px-4 flex-row items-center justify-center gap-2"
              >
                {busyAction === 'connect' ? (
                  <ActivityIndicator size="small" color="#0A0A0B" />
                ) : (
                  <Cloud size={15} color="#0A0A0B" strokeWidth={2.1} />
                )}
                <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                  {busyAction === 'connect'
                    ? 'Menyambung...'
                    : 'Sambung Google Drive'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View>
              <View className="rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] px-3.5 py-3 mb-4">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1 min-w-0">
                    <View className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <Text
                      numberOfLines={1}
                      className="text-xs font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
                    >
                      {session?.email || 'Google Drive Disambung'}
                    </Text>
                  </View>

                  <Pressable
                    onPress={handleDisconnect}
                    disabled={busyAction !== null}
                    className="flex-row items-center gap-1 px-2 py-1 rounded-md bg-zinc-200/70 dark:bg-[#1C1C1F]"
                  >
                    <LogOut size={11} color={colors.iconStrong} />
                    <Text className="text-[10.5px] font-medium text-zinc-700 dark:text-zinc-300">
                      Putus
                    </Text>
                  </Pressable>
                </View>

                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 mt-1.5"
                >
                  {driveFile?.modifiedTime
                    ? `Backup terakhir: ${formatDisplayDateTime(driveFile.modifiedTime)}`
                    : 'Belum ada fail backup (appTracker-backup.json) di Drive'}
                </Text>
              </View>

              <View className="gap-2.5">
                <Pressable
                  onPress={() => void handleBackupToDrive()}
                  disabled={busyAction !== null}
                  className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 px-4 flex-row items-center justify-center gap-2"
                >
                  {busyAction === 'backup' ? (
                    <ActivityIndicator size="small" color="#0A0A0B" />
                  ) : (
                    <CloudUpload size={15} color="#0A0A0B" strokeWidth={2.1} />
                  )}
                  <Text className="text-[13px] font-semibold text-white dark:text-[#0A0A0B]">
                    {busyAction === 'backup'
                      ? 'Memuat naik backup...'
                      : 'Backup ke Google Drive'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleRestoreFromDrive()}
                  disabled={busyAction !== null}
                  className="bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] rounded-lg py-3 px-4 flex-row items-center justify-center gap-2"
                >
                  {busyAction === 'restore' ? (
                    <ActivityIndicator size="small" color={colors.iconStrong} />
                  ) : (
                    <CloudDownload size={15} color={colors.iconStrong} strokeWidth={2.1} />
                  )}
                  <Text className="text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                    {busyAction === 'restore'
                      ? 'Memulihkan data...'
                      : 'Pulih dari Google Drive'}
                  </Text>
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
                Simpan semua Tugasan, Kewangan, dan Diari ke peranti anda dalam satu fail `.json`.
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
                Pulihkan data daripada fail `.json`. Data semasa akan digantikan dengan data dalam fail backup.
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
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[11.5px] font-mono text-zinc-900 dark:text-[#F4F4F5] mb-3 min-h-[88px]"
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
    </>
  );
}
