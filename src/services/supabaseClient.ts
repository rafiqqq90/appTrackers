import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { syncMetadataRepository } from '../repositories/syncMetadataRepository';

const META_URL_KEY = 'supabase_url';
const META_ANON_KEY = 'supabase_anon_key';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = normalizeSupabaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');
  const envAnon = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

  const savedUrl = normalizeSupabaseUrl(syncMetadataRepository.get(META_URL_KEY) ?? '');
  const savedAnon = (syncMetadataRepository.get(META_ANON_KEY) ?? '').trim();

  const url = savedUrl || (envUrl.includes('YOUR_PROJECT_ID') ? '' : envUrl);
  const anonKey = savedAnon || (envAnon.includes('YOUR_SUPABASE_ANON_KEY') ? '' : envAnon);

  return { url, anonKey };
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();
  syncMetadataRepository.set(META_URL_KEY, cleanUrl);
  syncMetadataRepository.set(META_ANON_KEY, cleanKey);
  cachedClient = null;
  cachedKey = '';
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey && url.startsWith('http'));
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey || !url.startsWith('http')) {
    return null;
  }

  const nextKey = `${url}::${anonKey}`;
  if (cachedClient && cachedKey === nextKey) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });
  cachedKey = nextKey;
  return cachedClient;
}
