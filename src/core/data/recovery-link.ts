export const RESET_PASSWORD_PATH = '/reset-password';

export type RecoveryProof =
  | { tokenHash: string }
  | { tokens: { access_token: string; refresh_token: string } }
  | { code: string };

export type RecoveryLink = { proof: RecoveryProof } | { expired: boolean };

export function readRecoveryLink(url: URL, legacyRecoveryVerifier: boolean): RecoveryLink | null {
  const fragment = new URLSearchParams(url.hash.slice(1));
  const params = url.searchParams;
  const path = url.pathname.replace(/\/$/, '');
  const recoveryPath = path === RESET_PASSWORD_PATH || path === '/forgot-password';
  const recoveryType = (fragment.get('type') ?? params.get('type')) === 'recovery';
  const code = params.get('code');
  if (!recoveryType && !recoveryPath && !(code && legacyRecoveryVerifier)) return null;

  if ([fragment, params].some((p) => p.has('error') || p.has('error_code'))) return { expired: true };
  const tokenHash = fragment.get('token_hash') ?? params.get('token_hash');
  if (tokenHash) return { proof: { tokenHash } };
  const access_token = fragment.get('access_token');
  const refresh_token = fragment.get('refresh_token');
  if (recoveryType && access_token && refresh_token) return { proof: { tokens: { access_token, refresh_token } } };
  if (code) return { proof: { code } };
  return recoveryType ? { expired: false } : null;
}
