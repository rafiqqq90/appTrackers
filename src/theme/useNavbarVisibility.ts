import { create } from 'zustand';

interface NavbarVisibilityState {
  visible: boolean;
  setVisible: (visible: boolean) => void;
  show: () => void;
}

export const useNavbarVisibilityStore = create<NavbarVisibilityState>((set) => ({
  visible: true,
  setVisible: (visible) =>
    set((state) => (state.visible === visible ? state : { visible })),
  show: () => set((state) => (state.visible ? state : { visible: true })),
}));
