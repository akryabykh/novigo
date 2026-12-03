import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { passwordSchema } from '../../core/validation';
import { useAuth } from '../../features/auth/auth-provider';
import { readRecoveryFragment } from '../../features/auth/recovery-link';
import { Button, Input, Logo, Screen, Text } from '../../ui/components';
import { spacing } from '../../ui/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { token_hash } = useLocalSearchParams<{ token_hash?: string }>();
  const { verifyRecovery, verifyRecoverySession, finishRecovery, recoveryUserId } = useAuth();
  const [callback] = useState(() => {
    const fragment = readRecoveryFragment(typeof window === 'undefined' ? '' : window.location.hash);
    return { ...fragment, tokenHash: fragment.tokenHash || (typeof token_hash === 'string' ? token_hash : null) };
  });
  const token = callback.tokenHash;
  const hasProof = Boolean(token || callback.session || recoveryUserId) && !callback.expired;
  useEffect(() => {
    if (typeof window === 'undefined' || !(token || callback.session || callback.expired)) return;
    // Clear the link after Expo Router has initialized its browser history.
    const frame = window.requestAnimationFrame(() => {
      if (window.location.pathname !== '/reset-password') return;
      window.history.replaceState(window.history.state, '', window.location.pathname);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [token, callback]);
  const recoveredUser = useRef<string>(undefined);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!hasProof) return;
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (confirm !== password) return setError('Пароли не совпадают');
    setError(undefined);
    setLoading(true);
    try {
      // A token in the active link takes priority over any previously received session.
      const userId = recoveredUser.current
        ?? (token ? await verifyRecovery(token)
          : callback.session ? await verifyRecoverySession(callback.session) : recoveryUserId);
      if (!userId) return;
      recoveredUser.current = userId;
      await finishRecovery(userId, password);
      setPassword('');
      setConfirm('');
      setDone(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось обновить пароль.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <View style={{ paddingTop: spacing['2xl'], gap: spacing.md }}>
        <Logo size={34} />
        <Text variant="title">Новый пароль</Text>
        {done ? <>
          <Text>Пароль обновлён.</Text>
          <Button title="Войти" onPress={() => router.replace('/(auth)/login')} />
        </> : <>
          {hasProof ? <>
            <Input label="Новый пароль" value={password} onChangeText={setPassword} autoComplete="new-password"
              secureTextEntry editable={!loading} />
            <Input label="Повторите пароль" value={confirm} onChangeText={setConfirm}
              secureTextEntry editable={!loading} />
            <Button title="Сохранить пароль" loading={loading} onPress={submit} />
          </> : <Text tone="muted">{callback.expired ? 'Срок действия ссылки истёк. Запросите новое письмо.' : 'Откройте ссылку из письма для восстановления.'}</Text>}
          {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
          <Button title="Запросить новое письмо" variant="ghost" disabled={loading}
            onPress={() => router.replace('/(auth)/forgot-password')} />
        </>}
      </View>
    </Screen>
  );
}
