import { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { deleteAvatar, getAvatarUrl, uploadAvatar } from '../../../core/data/avatar-repo';
import { nameSchema, passwordSchema } from '../../../core/validation';
import { useAuth } from '../../../features/auth/auth-provider';
import { useCalendar } from '../../../features/calendar/useCalendar';
import { recoveryAllowance } from '../../../features/goals/task-recovery';
import { useProfile, useUpdateNames, useRecoveryLimits } from '../../../features/queries';
import { prepareAvatar } from '../../../features/profile/avatar-image';
import {
  Button,
  Card,
  Input,
  SegmentedControl,
  Screen,
  Text,
} from '../../../ui/components';
import { BottomSheet } from '../../../ui/components/BottomSheet';
import { radius, spacing } from '../../../ui/theme';
import { useColors, useTheme, type ThemePreference } from '../../../ui/theme-provider';
import { confirmAction } from '../../../ui/confirm';

const THEME_SEGMENTS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'system', label: 'Система' },
];

export default function ProfileScreen() {
  const c = useColors();
  const router = useRouter();
  const { preference, setPreference } = useTheme();
  const { user, signOut, updatePassword } = useAuth();
  const uid = user?.id;
  const qc = useQueryClient();
  const { data: profile } = useProfile(uid);
  const { today } = useCalendar();
  const recoveries = useRecoveryLimits(uid, today);
  const goalRecoveries = useRecoveryLimits(uid, today, 'goal');
  const avatarKey = ['profile-avatar', uid];
  const { data: avatarUrl } = useQuery({ queryKey: avatarKey, enabled: !!uid,
    queryFn: () => getAvatarUrl(uid!), staleTime: 30 * 60 * 1000,
    refetchInterval: 45 * 60 * 1000, retry: 1 });
  const [panel, setPanel] = useState<'identity' | 'password' | 'theme' | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const chooseAvatar = () => {
    if (!uid || avatarBusy) return;
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setAvatarError('Выбор фото пока доступен в веб-приложении');
      return;
    }
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.style.display = 'none';
    document.body.appendChild(picker);
    picker.addEventListener('cancel', () => picker.remove(), { once: true });
    picker.onchange = async () => {
      const file = picker.files?.[0];
      picker.remove();
      if (!file) return;
      setAvatarBusy(true);
      setAvatarError(null);
      try {
        const photo = await prepareAvatar(file);
        const url = await uploadAvatar(uid, photo);
        qc.setQueryData(avatarKey, url);
      } catch (error) {
        setAvatarError(error instanceof Error ? error.message : 'Не удалось загрузить фото');
      } finally { setAvatarBusy(false); }
    };
    picker.click();
  };
  const removeAvatar = async () => {
    if (!uid || avatarBusy || !(await confirmAction('Убрать фото профиля?'))) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try { await deleteAvatar(uid); qc.setQueryData(avatarKey, null); }
    catch (error) { setAvatarError(error instanceof Error ? error.message : 'Не удалось убрать фото'); }
    finally { setAvatarBusy(false); }
  };
  const updateNames = useUpdateNames(uid);
  // Edited fields are stored as overrides on top of the loaded profile,
  // so we never sync server data into state via an effect.
  const [draft, setDraft] = useState<{ firstName?: string; lastName?: string; middleName?: string }>({});
  const firstName = draft.firstName ?? profile?.firstName ?? '';
  const lastName = draft.lastName ?? profile?.lastName ?? '';
  const middleName = draft.middleName ?? profile?.middleName ?? '';
  const setFirstName = (v: string) => { setNameMsg(null); setNameErr(null); setDraft((d) => ({ ...d, firstName: v })); };
  const setLastName = (v: string) => { setNameMsg(null); setNameErr(null); setDraft((d) => ({ ...d, lastName: v })); };
  const setMiddleName = (v: string) => { setNameMsg(null); setNameErr(null); setDraft((d) => ({ ...d, middleName: v })); };
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState<string | null>(null);

  const saveNames = () => {
    setNameErr(null);
    setNameMsg(null);
    const p = nameSchema.safeParse({ firstName, lastName, middleName });
    if (!p.success) return setNameErr(p.error.issues[0].message);
    updateNames.mutate(
      p.data,
      {
        onSuccess: () => setNameMsg('Сохранено'),
        onError: (e: any) => setNameErr(e?.message ?? 'Не удалось сохранить'),
      },
    );
  };

  // password change
  const [currentPwd, setCurrentPwd] = useState('');
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [pwdLoading, setPwdLoading] = useState(false);

  const changePassword = async () => {
    setPwdErr(null);
    setPwdMsg(null);
    if (!currentPwd) return setPwdErr('Введите текущий пароль');
    const p = passwordSchema.safeParse(pwd);
    if (!p.success) return setPwdErr(p.error.issues[0].message);
    if (pwd !== pwd2) return setPwdErr('Пароли не совпадают');
    setPwdLoading(true);
    try {
      await updatePassword(currentPwd, pwd);
      setCurrentPwd('');
      setPwd('');
      setPwd2('');
      setPwdMsg('Пароль обновлён');
    } catch (e: any) {
      setPwdErr(e?.message ?? 'Не удалось изменить пароль');
    } finally {
      setPwdLoading(false);
    }
  };

  const closePanel = () => {
    if (avatarBusy || updateNames.isPending || pwdLoading) return;
    setPanel(null);
    setDraft({});
    setNameMsg(null);
    setNameErr(null);
    setAvatarError(null);
    setCurrentPwd('');
    setPwd('');
    setPwd2('');
    setPwdMsg(null);
    setPwdErr(null);
  };
  const displayName = [profile?.firstName, profile?.lastName, profile?.middleName].filter(Boolean).join(' ');
  const initials = (profile?.firstName?.[0] ?? '') + (profile?.lastName?.[0] ?? '');

  return (
    <Screen edges={['top']}>
      <View style={{ paddingTop: spacing.md }}>
        <Text variant="title">Профиль</Text>
      </View>

      <Card padded={false}>
        <Pressable accessibilityRole="button" accessibilityLabel="Редактировать профиль"
          onPress={() => setPanel('identity')}
          style={({ pressed }) => ({
            flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md,
            opacity: pressed ? 0.7 : 1,
          })}>
          <View style={{ width: 44, height: 44, borderRadius: radius.full, overflow: 'hidden',
            backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={{ width: 44, height: 44 }} />
              : <Text variant="label" tone="accent">{initials.toUpperCase() || '🙂'}</Text>}
          </View>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Text variant="label" numberOfLines={1}>{displayName || 'Аккаунт'}</Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>{user?.email}</Text>
          </View>
          <Text variant="heading" tone="faint">›</Text>
        </Pressable>
      </Card>

      <Card padded={false} style={{ overflow: 'hidden' }}>
        <ProfileAction label="Тема" detail={THEME_SEGMENTS.find((item) => item.value === preference)?.label}
          onPress={() => setPanel('theme')} />
        <ProfileAction label="Сменить пароль" separated onPress={() => setPanel('password')} />
        <ProfileAction label="Счётчик" separated onPress={() => router.push('/(app)/(tabs)/counter')} />
        <ProfileAction label="Выйти" separated onPress={() => void signOut()} />
      </Card>

      {[
        { title: 'Восстановление задач', item: 'задачу', recoveries },
        { title: 'Восстановление целей', item: 'цель', recoveries: goalRecoveries },
      ].map(({ title, item, recoveries }) => (
        <Card key={title} style={{ gap: spacing.sm }}>
          <Text variant="heading">{title}</Text>
          <Text variant="caption" tone="muted">Осталось в этом месяце</Text>
          {([{ timeframe: 'day', label: 'За вчера' }, { timeframe: 'week', label: 'За прошлую неделю' },
            { timeframe: 'month', label: 'За прошлый месяц' }] as const).map(({ timeframe, label }) => (
            <View key={timeframe} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text variant="label">{label}</Text>
              <Text variant="label" tone="accent">{recoveries.data?.[timeframe] ?? '—'} / {recoveryAllowance[timeframe]}</Text>
            </View>
          ))}
          {recoveries.isError ? <Button title="Повторить загрузку" variant="ghost" size="md"
            onPress={() => void recoveries.refetch()} /> : null}
          <Text variant="caption" tone="muted">Открой прошлый период и нажми на пропущенную {item}. Лимиты обновляются первого числа каждого месяца.</Text>
        </Card>
      ))}

      {panel === 'identity' ? (
        <BottomSheet title="Редактировать профиль" onClose={closePanel}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Button title={avatarUrl ? 'Изменить фото' : 'Поставить фото'} size="md"
                variant="secondary" onPress={chooseAvatar} loading={avatarBusy} />
            </View>
            {avatarUrl ? <Button title="Убрать" size="md" variant="ghost" fullWidth={false}
              onPress={() => void removeAvatar()} disabled={avatarBusy} /> : null}
          </View>
          {avatarError ? <Text variant="caption" tone="danger">{avatarError}</Text> : null}
          <Input editable={!updateNames.isPending} label="Имя" value={firstName} onChangeText={setFirstName} />
          <Input editable={!updateNames.isPending} label="Фамилия" value={lastName} onChangeText={setLastName} />
          <Input editable={!updateNames.isPending} label="Отчество" value={middleName} onChangeText={setMiddleName} />
          {nameErr || nameMsg ? <Text variant="caption" tone={nameErr ? 'danger' : 'success'}>{nameErr ?? nameMsg}</Text> : null}
          <Button title="Сохранить" onPress={saveNames} loading={updateNames.isPending} size="md" />
        </BottomSheet>
      ) : null}

      {panel === 'password' ? (
        <BottomSheet title="Сменить пароль" onClose={closePanel}>
          <Input label="Текущий пароль" value={currentPwd} onChangeText={setCurrentPwd} editable={!pwdLoading}
            secureTextEntry autoComplete="current-password" />
          <Input label="Новый пароль" value={pwd} onChangeText={setPwd} editable={!pwdLoading}
            secureTextEntry autoComplete="new-password" />
          <Input label="Повторите пароль" value={pwd2} onChangeText={setPwd2} editable={!pwdLoading}
            secureTextEntry autoComplete="new-password" />
          {pwdErr || pwdMsg ? <Text variant="caption" tone={pwdErr ? 'danger' : 'success'}>{pwdErr ?? pwdMsg}</Text> : null}
          <Button title="Обновить пароль" onPress={changePassword} loading={pwdLoading} size="md" />
        </BottomSheet>
      ) : null}

      {panel === 'theme' ? (
        <BottomSheet title="Тема" onClose={closePanel}>
          <SegmentedControl segments={THEME_SEGMENTS} value={preference} onChange={setPreference} />
        </BottomSheet>
      ) : null}
    </Screen>
  );
}

function ProfileAction({ label, detail, separated, onPress }: {
  label: string;
  detail?: string;
  separated?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label}
      onPress={onPress} style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48,
        paddingHorizontal: spacing.md, borderColor: c.border,
        borderTopWidth: separated ? StyleSheet.hairlineWidth : 0,
        backgroundColor: pressed ? c.surfaceAlt : c.surface,
      })}>
      <Text variant="label" style={{ flex: 1 }}>{label}</Text>
      {detail ? <Text variant="caption" tone="muted">{detail}</Text> : null}
      {label !== 'Выйти' ? <Text variant="heading" tone="faint">›</Text> : null}
    </Pressable>
  );
}
