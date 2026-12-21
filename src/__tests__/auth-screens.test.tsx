import './ui-mocks';
import { jest, test, expect, afterEach } from '@jest/globals';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LoginScreen from '../app/(auth)/login';
import RegisterScreen from '../app/(auth)/register';
import CompleteProfileScreen from '../app/(auth)/complete-profile';
import ForgotPasswordScreen from '../app/(auth)/forgot-password';
import { readRecoveryLink } from '../core/data/recovery-link';
import ResetPasswordScreen from '../app/(auth)/reset-password';
import ProfileScreen from '../app/(app)/(tabs)/profile';
import { Input, Button } from '../ui/components';
import type { ReactElement } from 'react';

const mockSignIn = jest.fn<() => Promise<void>>();
const mockSignUp = jest.fn<() => Promise<'confirmed' | 'pending'>>();
const mockConfirm = jest.fn<() => Promise<void>>();
const mockVerifyRecovery = jest.fn<() => Promise<string>>();
const mockFinishRecovery = jest.fn<() => Promise<void>>();
const mockUpdatePassword = jest.fn<(current: string, next: string) => Promise<void>>();
const mockReset = jest.fn<() => Promise<void>>();
const mockComplete = jest.fn<() => Promise<unknown>>();
const mockMutate = jest.fn();
const mockSignOut = jest.fn<() => Promise<void>>();
jest.mock('../core/data/supabase', () => ({ initialRecoveryLink: null, clearInitialRecoveryLink: jest.fn() }));
jest.mock('expo-router', () => ({ Link: 'Link', useLocalSearchParams: () => ({ token_hash: 'fixture' }), useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock('../features/auth/auth-provider', () => ({ useAuth: () => ({
  user: { id:'u1', email:'qa@novigo.test' }, signInWithPassword: mockSignIn, signUpWithPassword: mockSignUp,
  sendPasswordReset: mockReset, completeProfile: mockComplete, updatePassword: mockUpdatePassword,
  confirmSignup: mockConfirm, verifyRecovery: mockVerifyRecovery, finishRecovery: mockFinishRecovery, signOut: mockSignOut,
}) }));
jest.mock('../features/queries', () => ({
  useProfile: () => ({ data: { firstName:'QA', lastName:'Local' } }),
  useTaskRecoveryLimits: () => ({ data: { day: 2, week: 1, month: 0 } }),
  useUpdateNames: () => ({ mutate:mockMutate, isPending:false }),
}));
jest.mock('../features/statistics/StatisticsContent', () => ({ StatisticsContent: () => null }));
jest.mock('../core/data/avatar-repo', () => ({ getAvatarUrl: jest.fn(async () => null),
  uploadAvatar: jest.fn(), deleteAvatar: jest.fn() }));
let tree: ReactTestRenderer;
let qc: QueryClient;
async function render(element: ReactElement) {
  qc = new QueryClient({defaultOptions:{queries:{gcTime:Infinity}}});
  await act(async () => { tree = create(<QueryClientProvider client={qc}>{element}</QueryClientProvider>); });
}
async function input(label: string, value: string) {
  await act(async () => tree.root.findAllByType(Input).find(n=>n.props.label===label)!.props.onChangeText(value));
}
async function press(title: string) {
  await act(async () => { await tree.root.findAllByType(Button).find(n=>n.props.title===title)!.props.onPress(); });
}
async function pressAction(accessibilityLabel: string) {
  await act(async () => tree.root.findAll(n => String(n.type) === 'Pressable')
    .find(n => n.props.accessibilityLabel === accessibilityLabel)!.props.onPress());
}
const text = () => tree.root.findAll(n=>String(n.type)==='Text').map(n=>n.props.children).flat().filter(v=>typeof v==='string').join(' ');
afterEach(async () => { if(tree)await act(async()=>tree.unmount()); qc?.clear(); jest.clearAllMocks(); });

test('login rejects invalid email without a network request and shows rejected credentials', async()=>{
  await render(<LoginScreen />); await press('Войти');
  expect(text()).toContain('Введите email'); expect(mockSignIn).not.toHaveBeenCalled();
  await input('Email','qa@novigo.test'); await input('Пароль','test-password');
  mockSignIn.mockRejectedValue(new Error('Invalid login credentials'));
  await press('Войти'); expect(text()).toContain('Неверный email или пароль');
  expect(tree.root.findAllByType(Button)[0].props.loading).toBe(false);
});
test('registration blocks mismatched passwords and missing first name',async()=>{
  await render(<RegisterScreen />); await input('Email','qa@novigo.test'); await input('Пароль','test-password');
  await input('Повторите пароль','different-password'); await press('Создать аккаунт');
  expect(text()).toContain('Пароли не совпадают');
  await input('Повторите пароль','test-password'); await press('Создать аккаунт');
  expect(text()).toContain('Имя обязательно'); expect(mockSignUp).not.toHaveBeenCalled();
});
test('incomplete profile rejects blank name; recovery displays send error', async()=>{
  await render(<CompleteProfileScreen />); await press('Готово');
  expect(text()).toContain('Имя обязательно'); expect(mockComplete).not.toHaveBeenCalled();
  await act(async()=>tree.unmount()); await render(<ForgotPasswordScreen />);
  await input('Email','qa@novigo.test'); mockReset.mockRejectedValue(new Error('offline'));
  await press('Отправить ссылку'); expect(text()).toContain('offline');
});
test('profile validates name and passwords without making invalid writes',async()=>{
  await render(<ProfileScreen />);
  expect(tree.root.findAllByType(Input)).toHaveLength(0);
  expect(text()).not.toContain('Скоро');
  await pressAction('Редактировать профиль');
  await input('Имя','   '); await press('Сохранить');
  expect(text()).toContain('Имя обязательно'); expect(mockMutate).not.toHaveBeenCalled();
  await pressAction('Закрыть');
  await pressAction('Сменить пароль');
  await input('Текущий пароль','previous-password');
  await input('Новый пароль','short'); await press('Обновить пароль');
  expect(text()).toContain('Минимум 8 символов');
  await input('Новый пароль','test-password'); await input('Повторите пароль','different-password');
  await press('Обновить пароль'); expect(text()).toContain('Пароли не совпадают');
});


test('profile saves trimmed names and clears success when the draft changes', async()=>{
  await render(<ProfileScreen />); await pressAction('Редактировать профиль'); await input('Имя','  QA  '); await press('Сохранить');
  expect(mockMutate).toHaveBeenCalledWith(expect.objectContaining({firstName:'QA'}),expect.any(Object));
  const callbacks = mockMutate.mock.calls[0][1] as {onSuccess:()=>void};
  await act(async()=>callbacks.onSuccess()); expect(text()).toContain('Сохранено');
  await input('Имя','Unsaved'); expect(text()).not.toContain('Сохранено');
});

test('registration waits for email confirmation before creating the profile', async () => {
  mockSignUp.mockResolvedValue('pending');
  mockConfirm.mockResolvedValue(undefined);
  mockComplete.mockResolvedValue({ id: 'u1' });
  await render(<RegisterScreen />);
  await input('Email', 'new@novigo.test');
  await input('Пароль', 'test-password');
  await input('Повторите пароль', 'test-password');
  await input('Имя', 'QA');
  await press('Создать аккаунт');
  expect(text()).toContain('Подтвердите почту');
  expect(mockComplete).not.toHaveBeenCalled();
  await input('Код из письма', '012345');
  await press('Подтвердить');
  expect(mockConfirm).toHaveBeenCalledWith('new@novigo.test', '012345');
  expect(mockComplete).toHaveBeenCalledTimes(1);
});

test('recovery checks the token before changing the password for its account', async () => {
  mockVerifyRecovery.mockResolvedValue('recovered');
  await render(<ResetPasswordScreen />);
  await input('Новый пароль', 'second-password');
  await input('Повторите пароль', 'second-password');
  await press('Сохранить пароль');
  expect(mockVerifyRecovery).toHaveBeenCalledWith({ tokenHash: 'fixture' });
  expect(mockFinishRecovery).toHaveBeenCalledWith('recovered', 'second-password');
  expect(text()).toContain('Пароль обновлён.');
});

test('profile forwards the existing and new passwords together', async () => {
  await render(<ProfileScreen />);
  await pressAction('Сменить пароль');
  await input('Текущий пароль', 'previous-password');
  await input('Новый пароль', 'second-password');
  await input('Повторите пароль', 'second-password');
  await press('Обновить пароль');
  expect(mockUpdatePassword).toHaveBeenCalledWith('previous-password', 'second-password');
});

test('the profile shows a wrong current password without reporting a successful change', async () => {
  mockUpdatePassword.mockRejectedValueOnce(new Error('Текущий пароль неверный.'));
  await render(<ProfileScreen />);
  await pressAction('Сменить пароль');
  await input('Текущий пароль', 'wrong-password');
  await input('Новый пароль', 'second-password');
  await input('Повторите пароль', 'second-password');
  await press('Обновить пароль');
  expect(text()).toContain('Текущий пароль неверный.');
  expect(text()).not.toContain('Пароль обновлён');
});

test('closing the password sheet clears the draft before it is reopened', async () => {
  await render(<ProfileScreen />);
  await pressAction('Сменить пароль');
  await input('Текущий пароль', 'previous-password');
  await pressAction('Закрыть');
  expect(tree.root.findAllByType(Input)).toHaveLength(0);
  await pressAction('Сменить пароль');
  expect(tree.root.findAllByType(Input).map((field) => field.props.value)).toEqual(['', '', '']);
});

test('the current and old email destinations preserve the recovery proof', () => {
  const url = (path: string) => new URL(path, 'https://novigo.test');
  for (const path of ['/reset-password', '/forgot-password', '/']) {
    expect(readRecoveryLink(url(`${path}#type=recovery&access_token=test-access&refresh_token=test-refresh`), false))
      .toEqual({ proof: { tokens: { access_token: 'test-access', refresh_token: 'test-refresh' } } });
  }
  expect(readRecoveryLink(url('/forgot-password?code=old-pkce-code'), true)).toEqual({ proof: { code: 'old-pkce-code' } });
  expect(readRecoveryLink(url('/?code=old-pkce-code'), true)).toEqual({ proof: { code: 'old-pkce-code' } });
  expect(readRecoveryLink(url('/?code=signup-code'), false)).toBeNull();
  expect(readRecoveryLink(url('/#type=signup&access_token=test-access&refresh_token=test-refresh'), false)).toBeNull();
  expect(readRecoveryLink(url('/forgot-password#error_code=otp_expired'), false)).toEqual({ expired: true });
  expect(readRecoveryLink(url('/forgot-password'), false)).toBeNull();
});
