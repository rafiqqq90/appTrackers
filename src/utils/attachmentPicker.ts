import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3 MB

export interface PickedAttachment {
  uri: string;
  name: string;
  isPdf: boolean;
}

export function isPdfAttachment(
  uri?: string | null,
  name?: string | null
): boolean {
  if (uri && uri.startsWith('data:application/pdf')) return true;
  if (name && name.toLowerCase().trim().endsWith('.pdf')) return true;
  if (uri && uri.toLowerCase().split('?')[0].endsWith('.pdf')) return true;
  return false;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

async function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

async function compressWebImageUri(uri: string): Promise<string> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return uri;
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const maxDim = 1000;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(uri);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        resolve(uri);
      }
    };
    img.onerror = () => resolve(uri);
    img.src = uri;
  });
}

/**
 * Picks an image or PDF document up to 3 MB.
 * Throws `Error('FILE_TOO_LARGE')` if the selected file exceeds 3 MB.
 */
export async function pickReceiptAttachment(
  defaultFileName: string
): Promise<PickedAttachment | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['image/*', 'application/pdf'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const webFile = (asset as { file?: File }).file;

  let fileSize =
    typeof asset.size === 'number'
      ? asset.size
      : typeof webFile?.size === 'number'
      ? webFile.size
      : null;

  if (fileSize === null && asset.uri) {
    try {
      const res = await fetch(asset.uri);
      const blob = await res.blob();
      fileSize = blob.size;
    } catch {
      fileSize = null;
    }
  }

  if (fileSize !== null && fileSize > MAX_ATTACHMENT_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  const name = asset.name || defaultFileName;
  const isPdf =
    asset.mimeType === 'application/pdf' || isPdfAttachment(asset.uri, name);

  if (isPdf) {
    let finalUri = asset.uri;
    if (Platform.OS === 'web') {
      const blob = webFile ?? (await (await fetch(asset.uri)).blob());
      if (blob.size > MAX_ATTACHMENT_BYTES) {
        throw new Error('FILE_TOO_LARGE');
      }
      finalUri = await readBlobAsDataUrl(blob);
    }
    return {
      uri: finalUri,
      name: name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`,
      isPdf: true,
    };
  }

  let finalUri = asset.uri;
  if (Platform.OS === 'web') {
    const sourceUri = webFile ? await readBlobAsDataUrl(webFile) : asset.uri;
    finalUri = await compressWebImageUri(sourceUri);
    if (
      finalUri.startsWith('data:') &&
      estimateDataUrlBytes(finalUri) > MAX_ATTACHMENT_BYTES
    ) {
      throw new Error('FILE_TOO_LARGE');
    }
  }

  return {
    uri: finalUri,
    name,
    isPdf: false,
  };
}
