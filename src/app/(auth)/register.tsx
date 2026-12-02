import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { qk } from '../../core/query';
import { emailSchema, nameSchema, passwordSchema } from '../../core/validation';
import { useAuth } from '../../features/auth/auth-provider';
import { Button, Input, Logo, Screen, Text } from '../../ui/components';
import { spacing } from '../../ui/theme';

export default function RegisterScreen() {
  const { signUpWithPassword, completeProfile, confirmSignup, resendSignup } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [pendingEmail, setPendingEmail] = useState<string>();
  const [verified, setVerified] = useState(false);
  const [code, setCode] = useState('');
  const [resendUntil, setResendUntil] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!resendUntil) return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [resendUntil]);

  const startWait = () => {
    setResendUntil(Date.now() + 60_000);
    setSeconds(60);
  };
  const finish = async () => {
    const profile = await completeProfile({ firstName, lastName, middleName });
    qc.setQueryData(qk.profile(profile.id), profile);
    router.replace('/(app)/(tabs)/tasks');
  };

  const submit = async () => {
    setError(null);

    const e = emailSchema.safeParse(email);
    if (!e.success) return setError(e.error.issues[0].message);
    const p = passwordSchema.safeParse(password);
    if (!p.success) return setError(p.error.issues[0].message);
    if (password !== confirm) return setError('Пароли не совпадают');
    const n = nameSchema.safeParse({ firstName, lastName, middleName });
    if (!n.success) return setError(n.error.issues[0].message);

    setLoading(true);
    try {
      const status = await signUpWithPassword(e.data, password);
      if (status === 'pending') {
        setPendingEmail(e.data);
        setNotice(undefined);
        setCode('');
        startWait();
        return;
      }
      setVerified(true);
      await finish();
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      if (msg.toLowerCase().includes('already') || msg.includes('registered')) {
        setError('Этот email уже зарегистрирован — войдите.');
      } else {
        setError(msg || 'Не удалось создать аккаунт');
      }
    } finally {
      setLoading(false);
    }
  };

  const verify = async () => {
    if (!pendingEmail && !verified) return;
    if (!verified && !/^\d{6,8}$/.test(code.trim())) return setError('Введите код из письма.');
    setLoading(true);
    setError(null);
    try {
      if (!verified && pendingEmail) {
        await confirmSignup(pendingEmail, code.trim());
        setVerified(true);
      }
      await finish();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось завершить регистрацию.');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (!pendingEmail || seconds || loading) return;
    setLoading(true);
    setError(null);
    setNotice(undefined);
    try {
      await resendSignup(pendingEmail);
      startWait();
      setNotice('Новый код запрошен. Проверьте входящие и спам.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось запросить код.');
    } finally {
      setLoading(false);
    }
  };

  if (pendingEmail || verified) {
    return (
      <Screen>
        <View style={{ paddingTop: spacing['2xl'], gap: spacing.md }}>
          <Logo size={34} />
          <Text variant="title">{verified ? 'Завершить регистрацию' : 'Подтвердите почту'}</Text>
          {!verified ? <>
            <Text tone="muted">Введите код из письма на {pendingEmail}.</Text>
            <Input label="Код из письма" value={code} onChangeText={setCode} editable={!loading}
              keyboardType="number-pad" autoComplete="one-time-code" maxLength={8} />
          </> : null}
          {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
          {notice ? <Text variant="caption" tone="muted">{notice}</Text> : null}
          <Button title={verified ? 'Продолжить' : 'Подтвердить'} onPress={verify} loading={loading} />
          {!verified ? <>
            <Button title={seconds ? `Повторить через ${seconds} с` : 'Отправить код повторно'}
              variant="secondary" onPress={resend} disabled={!!seconds || loading} />
            <Button title="Исправить адрес" variant="ghost" disabled={loading}
              onPress={() => { setPendingEmail(undefined); setError(null); }} />
          </> : null}
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ paddingTop: spacing['2xl'], gap: spacing.sm }}>
        <Logo size={34} />
        <Text variant="title">Создать аккаунт</Text>
        <Text variant="body" tone="muted">
          Пара полей — и можно ставить первые цели.
        </Text>
      </View>

      <View style={{ gap: spacing.lg, marginTop: spacing.md }}>
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        <Input
          label="Пароль"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="минимум 8 символов"
        />
        <Input
          label="Повторите пароль"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          placeholder="••••••••"
        />
        <Input label="Имя" value={firstName} onChangeText={setFirstName} placeholder="Артём" />
        <Input
          label="Фамилия"
          value={lastName}
          onChangeText={setLastName}
          placeholder="(необязательно)"
        />
        <Input
          label="Отчество"
          value={middleName}
          onChangeText={setMiddleName}
          placeholder="(необязательно)"
        />

        {error ? (
          <Text variant="caption" tone="danger">
            {error}
          </Text>
        ) : null}

        <Button title="Создать аккаунт" onPress={submit} loading={loading} />
      </View>

      <View style={{ alignItems: 'center', marginTop: spacing.lg }}>
        <Text variant="label" tone="muted" onPress={() => router.replace('/(auth)/login')}>
          Уже есть аккаунт?{' '}
          <Text tone="accent" variant="label">
            Войти
          </Text>
        </Text>
      </View>
    </Screen>
  );
}
