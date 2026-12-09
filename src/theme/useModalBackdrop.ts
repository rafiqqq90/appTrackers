import { create } from 'zustand';

export interface ActiveConfirmDialog {
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export interface ActiveReceiptPreview {
  uri: string;
  title: string;
  date: string;
  onClose: () => void;
}

interface ModalBackdropState {
  openCount: number;
  activeConfirm: ActiveConfirmDialog | null;
  activeReceiptPreview: ActiveReceiptPreview | null;
  backupModalRequestTick: number;
  openSheet: () => void;
  closeSheet: () => void;
  setActiveConfirm: (dialog: ActiveConfirmDialog | null) => void;
  setActiveReceiptPreview: (preview: ActiveReceiptPreview | null) => void;
  requestOpenBackupModal: () => void;
}

/**
 * Tracks active Bottom Sheets so:
 * 1. The root app view smoothly scales down (iOS / Threads Background Scale-Down).
 * 2. Delete confirmation & receipt preview overlays render directly inside the active
 *    Bottom Sheet's Modal portal (avoiding iOS/Web stacked <Modal> z-index bugs).
 */
export const useModalBackdropStore = create<ModalBackdropState>((set) => ({
  openCount: 0,
  activeConfirm: null,
  activeReceiptPreview: null,
  backupModalRequestTick: 0,
  openSheet: () => set((s) => ({ openCount: s.openCount + 1 })),
  closeSheet: () => set((s) => ({ openCount: Math.max(0, s.openCount - 1) })),
  setActiveConfirm: (dialog) => set({ activeConfirm: dialog }),
  setActiveReceiptPreview: (preview) => set({ activeReceiptPreview: preview }),
  requestOpenBackupModal: () =>
    set((s) => ({ backupModalRequestTick: s.backupModalRequestTick + 1 })),
}));
