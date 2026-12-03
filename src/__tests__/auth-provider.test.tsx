import './ui-mocks';
import { jest, test, expect, beforeEach, afterEach } from '@jest/globals';
import { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AuthProvider, useAuth } from '../features/auth/auth-provider';

const account = { id: 'signed-in-account', email: 'qa@novigo.test' };
const recovered = { id: 'recovered-account' };
const mockGetSession = jest.fn(async () => ({ data: { session: { user: account } } }));
type PasswordUpdate = { current_password?: string; password: string };
type RecoveryTokens = { access_token: string; refresh_token: string };
const mockUpdateUser = jest.fn<(attributes: PasswordUpdate) => Promise<{ error: null }>>().mockResolvedValue({ error: null });
const mockCheckPassword = jest.fn<(_credentials: { email: string; password: string }) => Promise<{
  data: { user: typeof account | null; session: { user: typeof account } | null };
  error: { code: string } | null;
}>>(async () => ({
  data: { user: account, session: { user: account } }, error: null,
}));
const mockLoadRecoverySession = jest.fn(async () => ({ data: { session: { user: recovered } }, error: null }));
const mockSetRecoverySession = jest.fn<(tokens: RecoveryTokens) => ReturnType<typeof mockLoadRecoverySession>>()
  .mockImplementation(() => mockLoadRecoverySession());
const mockUpdateRecoveryUser = jest.fn<(attributes: PasswordUpdate) => Promise<{ error: null }>>().mockResolvedValue({ error: null });
const mockSignOut = jest.fn(async () => ({ error: null }));

jest.mock('expo/virtual/env', () => ({ env: {} }));
jest.mock('../core/data', () => ({
  supabase: { auth: {
    getSession: () => mockGetSession(),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    updateUser: (attributes: PasswordUpdate) => mockUpdateUser(attributes),
    signOut: () => mockSignOut(),
  } },
  passwordRecoveryAuth: {
    getSession: () => mockLoadRecoverySession(),
    setSession: (tokens: RecoveryTokens) => mockSetRecoverySession(tokens),
    updateUser: (attributes: PasswordUpdate) => mockUpdateRecoveryUser(attributes),
    signOut: () => mockSignOut(),
  },
}));
jest.mock('../core/data/supabase', () => ({ passwordCheckAuth: {
  signInWithPassword: (credentials: Parameters<typeof mockCheckPassword>[0]) => mockCheckPassword(credentials),
  signOut: () => mockSignOut(),
} }));

let tree: ReactTestRenderer;
let auth: ReturnType<typeof useAuth>;
function CaptureAuth() {
  const value = useAuth();
  useEffect(() => { auth = value; }, [value]);
  return null;
}
beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  await act(async () => { tree = create(<AuthProvider><CaptureAuth /></AuthProvider>); });
});
afterEach(async () => {
  await act(async () => tree.unmount());
  jest.useRealTimers();
});

test('an incorrect current password never reaches the password update endpoint', async () => {
  mockCheckPassword.mockResolvedValueOnce({
    data: { user: null, session: null }, error: { code: 'invalid_credentials' },
  });
  await expect(auth.updatePassword('wrong-password', 'new-password')).rejects.toThrow('Текущий пароль неверный.');
  expect(mockCheckPassword).toHaveBeenCalledWith({ email: account.email, password: 'wrong-password' });
  expect(mockUpdateUser).not.toHaveBeenCalled();
  await auth.updatePassword('current-password', 'new-password');
  expect(mockUpdateUser).toHaveBeenCalledWith({ current_password: 'current-password', password: 'new-password' });
});

test('a reset uses the recovery session and never changes the signed-in account', async () => {
  const tokens = { access_token: 'recovery-access', refresh_token: 'recovery-refresh' };
  const userId = await auth.verifyRecovery({ tokens });
  expect(userId).toBe(recovered.id);
  await auth.finishRecovery(userId, 'new-password');
  expect(mockSetRecoverySession).toHaveBeenCalledWith(tokens);
  expect(mockUpdateRecoveryUser).toHaveBeenCalledWith({ password: 'new-password' });
  expect(mockUpdateUser).not.toHaveBeenCalled();
});
