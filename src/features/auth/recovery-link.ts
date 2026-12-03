export function readRecoveryFragment(fragment: string) {
  const params = new URLSearchParams(fragment.startsWith('#') ? fragment.slice(1) : fragment);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  return {
    tokenHash: params.get('token_hash'),
    session: params.get('type') === 'recovery' && accessToken && refreshToken
      ? { access_token: accessToken, refresh_token: refreshToken }
      : null,
    expired: params.has('error') || params.has('error_code'),
  };
}
