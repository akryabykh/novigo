import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { clearInitialRecoveryLink, initialRecoveryLink } from '../../core/data/supabase';
import { passwordSchema } from '../../core/validation';
import { useAuth } from '../../features/auth/auth-provider';
import { Button, Input, Logo, Screen, Text } from '../../ui/components';
import { spacing } from '../../ui/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { token_hash } = useLocalSearchParams<{ token_hash?: string }>();
  const { verifyRecovery, finishRecovery } = useAuth();
  const [callback] = useState(() => initialRecoveryLink
    ?? (typeof token_hash === 'string' ? { proof: { tokenHash: token_hash } } : null));
  useEffect(clearInitialRecoveryLink, []);
  const proof = callback && 'proof' in callback ? callback.proof : null;
  const expired = callback && 'expired' in callback && callback.expired;
  const recoveredUser = useRef<string>(undefined);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!proof) return;
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (confirm !== password) return setError('Пароли не совпадают');
    setError(undefined);
    setLoading(true);
    try {
      const userId = recoveredUser.current ?? await verifyRecovery(proof);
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
          {proof ? <>
            <Input label="Новый пароль" value={password} onChangeText={setPassword} autoComplete="new-password"
              secureTextEntry editable={!loading} />
            <Input label="Повторите пароль" value={confirm} onChangeText={setConfirm}
              secureTextEntry editable={!loading} />
            <Button title="Сохранить пароль" loading={loading} onPress={submit} />
          </> : <Text tone="muted">{expired ? 'Срок действия ссылки истёк. Запросите новое письмо.' : 'Откройте ссылку из письма для восстановления.'}</Text>}
          {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
          <Button title="Запросить новое письмо" variant="ghost" disabled={loading}
            onPress={() => router.replace('/(auth)/forgot-password')} />
        </>}
      </View>
    </Screen>
  );
}
