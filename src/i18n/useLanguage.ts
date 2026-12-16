import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  LANGUAGE_OPTIONS,
  translateString,
  type AppLanguage,
  type LanguageOption,
} from './translations';

export { LANGUAGE_OPTIONS, type AppLanguage, type LanguageOption };

const LANGUAGE_STORAGE_KEY = 'myrutin_app_language';
const VALID_LANGUAGE_CODES = new Set<string>(LANGUAGE_OPTIONS.map((l) => l.code));

interface LanguageState {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: 'en',
  setLanguage: (lang) => {
    set({ language: lang });
    void AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang).catch(() => {
      // ignore storage write error
    });
  },
}));

let initialized = false;

export function initializeLanguage(): void {
  if (initialized) return;
  initialized = true;
  void AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
    .then((saved) => {
      if (saved && VALID_LANGUAGE_CODES.has(saved)) {
        useLanguageStore.setState({ language: saved as AppLanguage });
      }
    })
    .catch(() => {
      // keep default 'en'
    });
}

/**
 * Reactive language hook for UI localization (default: English `'en'`).
 * Supports EN, MS, ZH, JA, FR, DE, ES, IT, PT, NL.
 */
export function useLanguage() {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const isMs = language === 'ms';
  const currentOption =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language) ?? LANGUAGE_OPTIONS[0];

  const pick = <T,>(en: T, ms: T): T => {
    if (language === 'en') return en;
    if (language === 'ms') return ms;
    if (typeof en === 'string') {
      return translateString(en, language) as T;
    }
    return en;
  };

  return { language, isMs, currentOption, setLanguage, pick };
}
