import type { Session, User } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { createProfile, getProfile, passwordRecoveryAuth, supabase } from '../../core/data';
import type { Profile } from '../../core/domain';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  initializing: boolean;
  recoveryUserId: string | undefined;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string) => Promise<'confirmed' | 'pending'>;
  confirmSignup: (email: string, code: string) => Promise<void>;
  resendSignup: (email: string) => Promise<void>;
  verifyRecovery: (tokenHash: string) => Promise<string>;
  verifyRecoverySession: (tokens: { access_token: string; refresh_token: string }) => Promise<string>;
  finishRecovery: (userId: string, password: string) => Promise<void>;
  /** create the profile row with the user's name (after sign up); returns it */
  completeProfile: (name: { firstName: string; lastName?: string; middleName?: string }) => Promise<Profile>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (currentPassword: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Guard against the auth call hanging forever (e.g. cold Supabase project). */
function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(msg)), ms)),
  ]);
}
const SLOW = 'Сервер долго не отвечает — попробуйте ещё раз.';
const RECOVERY_URL = new URL('/reset-password',
  process.env.EXPO_PUBLIC_NOVIGO_URL || 'https://novigo-orpin.vercel.app').href;

async function cachedOfflineSession(): Promise<Session | null> {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return null;
  try {
    const raw = await AsyncStorage.getItem('sb-novigo-auth');
    const session = raw ? JSON.parse(raw) as Session : null;
    return session?.user?.id ? session : null;
  } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [recoveryUserId, setRecoveryUserId] = useState<string>();

  useEffect(() => {
    withTimeout(supabase.auth.getSession(), 15000, SLOW)
      .then(async ({ data }) => setSession(data.session ?? await cachedOfflineSession()))
      .catch(async () => setSession(await cachedOfflineSession()))
      .finally(() => setInitializing(false));
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      const nextId = next?.user.id;
      setRecoveryUserId((current) => event === 'PASSWORD_RECOVERY' ? nextId : current === nextId ? current : undefined);
    });
    const onReconnect = () => { void supabase.auth.getSession().then(({ data }) => { if (data.session) setSession(data.session); }).catch(() => {}); };
    if (typeof window !== 'undefined') window.addEventListener('online', onReconnect);
    return () => {
      sub.subscription.unsubscribe();
      if (typeof window !== 'undefined') window.removeEventListener('online', onReconnect);
    };
  }, []);

  const signInWithPassword = async (email: string, password: string) => {
    const { error } = await withTimeout(
      supabase.auth.signInWithPassword({ email: email.trim(), password }),
      15000,
      SLOW,
    );
    if (error) throw error;
  };

  const signUpWithPassword: AuthContextValue['signUpWithPassword'] = async (email, password) => {
    const { data, error } = await withTimeout(
      supabase.auth.signUp({ email: email.trim(), password }),
      15000,
      SLOW,
    );
    if (error) throw error;
    return data.session ? 'confirmed' : 'pending';
  };

  const confirmSignup = async (email: string, code: string) => {
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error?.code === 'otp_expired') throw new Error('Код неверный или истёк. Запросите новый.');
    if (error) throw error;
    if (!data.session) throw new Error('Не удалось подтвердить почту.');
  };

  const resendSignup = async (email: string) => {
    const { error } = await supabase.auth.resend({ email, type: 'signup' });
    if (error) throw error;
  };

  const completeProfile: AuthContextValue['completeProfile'] = async (name) => {
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) throw new Error('Нет активной сессии');
    const existing = await getProfile(uid);
    if (existing) return existing;
    return createProfile({
      id: uid,
      firstName: name.firstName.trim(),
      lastName: name.lastName?.trim() || null,
      middleName: name.middleName?.trim() || null,
    });
  };

  const sendPasswordReset = async (email: string) => {
    const { error } = await passwordRecoveryAuth.resetPasswordForEmail(email.trim(), { redirectTo: RECOVERY_URL });
    if (error) throw error;
  };

  const updatePassword = async (currentPassword: string, password: string) => {
    const { error } = await supabase.auth.updateUser({ current_password: currentPassword, password });
    if (error) {
      if (error.code === 'invalid_credentials') throw new Error('Текущий пароль неверный.');
      throw error;
    }
  };

  const verifyRecovery = async (tokenHash: string) => {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error || !data.session) throw new Error('Ссылка недействительна или истекла. Запросите новое письмо.');
    return data.session.user.id;
  };

  const verifyRecoverySession: AuthContextValue['verifyRecoverySession'] = async (tokens) => {
    const { data, error } = await supabase.auth.setSession(tokens);
    if (error || !data.session) throw new Error('Ссылка недействительна или истекла. Запросите новое письмо.');
    return data.session.user.id;
  };

  const finishRecovery = async (userId: string, password: string) => {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id !== userId) throw new Error('Откройте новую ссылку для восстановления.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    const result = await supabase.auth.signOut({ scope: 'local' });
    if (result.error) throw result.error;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        initializing,
        recoveryUserId,
        signInWithPassword,
        signUpWithPassword,
        confirmSignup,
        resendSignup,
        verifyRecovery,
        verifyRecoverySession,
        finishRecovery,
        completeProfile,
        sendPasswordReset,
        updatePassword,
        signOut,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
