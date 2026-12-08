import { Platform } from 'react-native';

const BACKUP_FILE_NAME = 'appTracker-backup.json';
const DRIVE_SCOPES =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';
const CLIENT_ID_STORAGE_KEY = 'apptracker_google_client_id';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface DriveAuthSession {
  accessToken: string;
  email: string | null;
  expiresAt: number;
}

export function getSavedGoogleClientId(): string {
  const envId =
    typeof process !== 'undefined'
      ? process.env?.EXPO_PUBLIC_GOOGLE_CLIENT_ID ?? ''
      : '';
  if (envId.trim()) return envId.trim();
  try {
    return globalThis.localStorage?.getItem(CLIENT_ID_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveGoogleClientId(clientId: string): void {
  try {
    const trimmed = clientId.trim();
    if (trimmed) {
      globalThis.localStorage?.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
    } else {
      globalThis.localStorage?.removeItem(CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function loadGisScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      reject(
        new Error(
          'Log masuk Google Drive secara terus hanya disokong pada paparan Web / PWA buat masa ini.'
        )
      );
      return;
    }

    const win = globalThis as any;
    if (win.google?.accounts?.oauth2) {
      resolve();
      return;
    }

    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Gagal memuatkan skrip Google Sign-In.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Gagal memuatkan skrip Google Sign-In. Semak sambungan internet.'));
    document.head.appendChild(script);
  });
}

async function fetchUserEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { email?: string };
    return data.email ?? null;
  } catch {
    return null;
  }
}

export async function signInWithGoogleDrive(
  clientId: string
): Promise<DriveAuthSession> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Sila masukkan Google OAuth Client ID terlebih dahulu.');
  }

  await loadGisScript();

  const tokenResult = await new Promise<{
    accessToken: string;
    expiresIn: number;
  }>((resolve, reject) => {
    const win = globalThis as any;
    const oauth2 = win.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google Identity Services tidak tersedia.'));
      return;
    }

    const tokenClient = oauth2.initTokenClient({
      client_id: trimmedId,
      scope: DRIVE_SCOPES,
      callback: (response: any) => {
        if (response?.error) {
          reject(
            new Error(
              response.error_description ||
                `Log masuk Google dibatalkan (${response.error}).`
            )
          );
          return;
        }
        if (!response?.access_token) {
          reject(new Error('Tiada token akses diterima daripada Google.'));
          return;
        }
        resolve({
          accessToken: response.access_token as string,
          expiresIn: Number(response.expires_in ?? 3600),
        });
      },
      error_callback: () => {
        reject(new Error('Tetingkap log masuk Google ditutup sebelum selesai.'));
      },
    });

    tokenClient.requestAccessToken({ prompt: '' });
  });

  const email = await fetchUserEmail(tokenResult.accessToken);
  return {
    accessToken: tokenResult.accessToken,
    email,
    expiresAt: Date.now() + tokenResult.expiresIn * 1000,
  };
}

export async function findDriveBackupFile(
  accessToken: string
): Promise<DriveFileMeta | null> {
  const query = encodeURIComponent(
    `name = '${BACKUP_FILE_NAME}' and trashed = false`
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=1`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new Error(`Gagal menyemak Google Drive (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function uploadBackupToDrive(
  accessToken: string,
  jsonContent: string
): Promise<DriveFileMeta> {
  const existing = await findDriveBackupFile(accessToken);

  if (existing) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=media&fields=id,name,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonContent,
      }
    );

    if (!res.ok) {
      throw new Error(`Gagal mengemaskini backup di Google Drive (HTTP ${res.status}).`);
    }

    return (await res.json()) as DriveFileMeta;
  }

  const boundary = '-------apptracker_backup_boundary';
  const metadata = JSON.stringify({
    name: BACKUP_FILE_NAME,
    mimeType: 'application/json',
  });

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    throw new Error(`Gagal memuat naik backup ke Google Drive (HTTP ${res.status}).`);
  }

  return (await res.json()) as DriveFileMeta;
}

export async function downloadBackupFromDrive(
  accessToken: string
): Promise<{ file: DriveFileMeta; json: string }> {
  const existing = await findDriveBackupFile(accessToken);
  if (!existing) {
    throw new Error(
      `Fail "${BACKUP_FILE_NAME}" tidak ditemui dalam Google Drive anda. Sila buat backup terlebih dahulu.`
    );
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error(`Gagal memuat turun backup dari Google Drive (HTTP ${res.status}).`);
  }

  const json = await res.text();
  return { file: existing, json };
}
