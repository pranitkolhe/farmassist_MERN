import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'farmassist_token';
const USER_ID_KEY = 'farmassist_user_id';
const USER_NAME_KEY = 'farmassist_user_name';

export interface SessionUser {
  _id: string;
  name: string;
}

/** Pure-JS base64url decode (no atob in React Native / Hermes). */
const base64UrlDecode = (input: string): string => {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  let bits = 0;
  let acc = 0;
  for (const ch of padded) {
    if (ch === '=') break;
    const v = chars.indexOf(ch);
    if (v < 0) continue;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((acc >> bits) & 0xff);
    }
  }
  // The JWT payload is ASCII JSON, so char codes map directly.
  return decodeURIComponent(
    out
      .split('')
      .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
      .join(''),
  );
};

export const getToken = (): Promise<string | null> => SecureStore.getItemAsync(TOKEN_KEY);

export const isLoggedIn = async (): Promise<boolean> => {
  const token = await getToken();
  if (!token || token === 'null' || token === 'undefined') return false;
  try {
    const payload = JSON.parse(base64UrlDecode(token.split('.')[1]));
    return !payload.exp || payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
};

export const saveSession = async (token: string, user?: SessionUser) => {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  if (user) {
    await SecureStore.setItemAsync(USER_ID_KEY, user._id);
    await SecureStore.setItemAsync(USER_NAME_KEY, user.name);
  }
};

export const clearSession = async () => {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(USER_ID_KEY);
  await SecureStore.deleteItemAsync(USER_NAME_KEY);
};

export const getUserName = async (): Promise<string> =>
  (await SecureStore.getItemAsync(USER_NAME_KEY)) || 'Farmer';

export const setUserName = (name: string) => SecureStore.setItemAsync(USER_NAME_KEY, name);

/** Route to open after login, based on the server's redirect hint (same as website). */
export const routeForRedirect = (redirect?: string): string => {
  if (redirect === 'CHANGE_PASSWORD') return '/(auth)/change-password';
  if (redirect === 'PROFILE_SETUP' || redirect === 'PROFILE') return '/(tabs)/profile?setup=1';
  return '/(tabs)/home';
};
