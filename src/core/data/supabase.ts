// Supabase client (web + native). Session persisted via AsyncStorage.
import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { readRecoveryLink, RESET_PASSWORD_PATH, type RecoveryLink } from './recovery-link';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

// Russian ISPs throttle Cloudflare (which fronts every *.supabase.co endpoint) to
// ~16KB per connection, so direct browser→Supabase requests stall / never complete.
// On the DEPLOYED web app we route Supabase through our own Vercel origin
// (/supabase-api → rewrite in vercel.json). Vercel is not behind Cloudflare, so the
// browser never connects to supabase.co directly; the Cloudflare hop happens
// server-side from Vercel's network, where there is no throttling.
// Native builds and local web dev (no rewrite) keep talking to Supabase directly.
function resolveClientUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const { hostname, origin } = window.location;
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
    if (!isLocal) return `${origin}/supabase-api`;
  }
  return url || 'https://placeholder.supabase.co';
}
const clientUrl = resolveClientUrl();
const authStorageKey = 'sb-novigo-auth';
const recoveryStorageKey = 'sb-novigo-recovery-request';
const legacyVerifierKey = `${authStorageKey}-code-verifier`;
const recoveryVerifierKey = `${recoveryStorageKey}-code-verifier`;

function captureRecoveryLink(): RecoveryLink | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  let legacyRecoveryVerifier = false;
  if (url.searchParams.has('code')) {
    try {
      legacyRecoveryVerifier = String(JSON.parse(window.localStorage.getItem(legacyVerifierKey) ?? 'null')).endsWith('/recovery');
    } catch { /* Storage may be blocked in the browser. */ }
  }
  const link = readRecoveryLink(url, legacyRecoveryVerifier);
  if (link) window.history.replaceState(window.history.state, '', RESET_PASSWORD_PATH);
  return link;
}

// Capture old email redirects before the regular client can treat them as a login.
export let initialRecoveryLink = captureRecoveryLink();
export function clearInitialRecoveryLink() { initialRecoveryLink = null; }

// Free-tier Supabase compute sleeps when idle; the first request after a pause can
// stall until the DB wakes. The default fetch waits forever, so a single stalled
// request hangs the whole screen on skeletons (browser only gives up after ~2 min).
// Abort at 8s so react-query can fail fast and retry into the now-awake DB.
const FETCH_TIMEOUT_MS = 8_000;

const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const external = init?.signal;
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
};

/** False until real Supabase credentials are present in .env. Drives a setup screen. */
export const isSupabaseConfigured =
  !!url && !!anonKey && !url.includes('YOUR-PROJECT-REF') && !anonKey.includes('YOUR-ANON');

export const supabase = createClient(clientUrl, anonKey || 'placeholder', {
  auth: {
    storage: AsyncStorage,
    // Stable key so the session survives the web URL being the proxy origin
    // (otherwise supabase-js derives the key from the URL and they'd diverge).
    storageKey: authStorageKey,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web' && !initialRecoveryLink,
    flowType: 'pkce',
    // No-op lock: the default navigator.locks-based lock can deadlock on web
    // (auth + queries hang forever). We run single-user, so cross-tab locking
    // isn't needed — just run the operation.
    lock: (_name: string, _acquireTimeout: number, fn: () => Promise<any>) => fn(),
  },
  global: { fetch: fetchWithTimeout },
});

// Connect the websocket directly to Supabase. The Vercel REST rewrite is HTTP-only.
export function createWorkspaceRealtimeClient(uid: string) {
  return createClient(url || 'https://placeholder.supabase.co', anonKey || 'placeholder', {
    accessToken: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.user.id === uid ? session.access_token : null;
    },
  });
}

// Recovery lives in memory. An older PKCE link may use the original browser's
// recovery verifier, but it must never populate the persisted login client.
const recoveryStorage = new Map<string, string>();
async function readLegacyRecoveryVerifier() {
  try {
    const raw = await AsyncStorage.getItem(legacyVerifierKey);
    return raw && String(JSON.parse(raw)).endsWith('/recovery') ? raw : null;
  } catch { return null; }
}

export const passwordRecoveryAuth = createClient(clientUrl, anonKey || 'placeholder', {
  auth: {
    storageKey: recoveryStorageKey,
    storage: {
      getItem: async (key) => {
        return key === recoveryVerifierKey ? readLegacyRecoveryVerifier() : recoveryStorage.get(key) ?? null;
      },
      setItem: (key, value) => { recoveryStorage.set(key, value); },
      removeItem: async (key) => {
        recoveryStorage.delete(key);
        if (key === recoveryVerifierKey && await readLegacyRecoveryVerifier()) await AsyncStorage.removeItem(legacyVerifierKey);
      },
    },
    flowType: 'implicit',
    autoRefreshToken: false,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: { fetch: fetchWithTimeout },
}).auth;

export const passwordCheckAuth = createClient(clientUrl, anonKey || 'placeholder', {
  auth: {
    storageKey: 'sb-novigo-password-check',
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
  global: { fetch: fetchWithTimeout },
}).auth;
