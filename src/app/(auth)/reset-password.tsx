import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { passwordSchema } from '../../core/validation';
import { useAuth } from '../../features/auth/auth-provider';
import { Button, Input, Logo, Screen, Text } from '../../ui/components';
import { spacing } from '../../ui/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { token_hash } = useLocalSearchParams<{ token_hash?: string }>();
  const { verifyRecovery, finishRecovery } = useAuth();
  const [token] = useState(() => {
    const fragment = typeof window === 'undefined' ? '' : window.location.hash.slice(1);
    return new URLSearchParams(fragment).get('token_hash') || (typeof token_hash === 'string' ? token_hash : undefined);
  });
  const recoveredUser = useRef<string>(undefined);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!token) return;
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (confirm !== password) return setError('Пароли не совпадают');
    setError(undefined);
    setLoading(true);
    try {
      recoveredUser.current ??= await verifyRecovery(token);
      await finishRecovery(recoveredUser.current, password);
      setPassword('');
      setConfirm('');
      setDone(true);
      if (typeof window !== 'undefined') {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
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
          {token ? <>
            <Input label="Новый пароль" value={password} onChangeText={setPassword} autoComplete="new-password"
              secureTextEntry editable={!loading} />
            <Input label="Повторите пароль" value={confirm} onChangeText={setConfirm}
              secureTextEntry editable={!loading} />
            <Button title="Сохранить пароль" loading={loading} onPress={submit} />
          </> : <Text tone="muted">Откройте ссылку из письма для восстановления.</Text>}
          {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
          <Button title="Запросить новое письмо" variant="ghost" disabled={loading}
            onPress={() => router.replace('/(auth)/forgot-password')} />
        </>}
      </View>
    </Screen>
  );
}
