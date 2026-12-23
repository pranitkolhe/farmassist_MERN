import axios, { type AxiosInstance } from 'axios';
import Constants from 'expo-constants';
import { clearSession, getToken } from '../utils/auth';

/** Default timeout for most calls (ms). Market and disease calls override this. */
export const DEFAULT_TIMEOUT = 15000;
export const MARKET_TIMEOUT = 60000;
export const DISEASE_TIMEOUT = 60000;

/**
 * Backend base URL. Priority:
 *  1. EXPO_PUBLIC_API_URL from .env (e.g. http://192.168.1.10:5001/api)
 *  2. The Expo dev server's host IP (the Mac the phone is connected to):
 *     http://<host-from-hostUri>:5001/api
 * NEVER hardcode localhost / 127.0.0.1 — on the phone that is the phone itself.
 * NEVER hardcode a LAN IP — the Mac's IP changes between networks.
 */
export function resolveBaseUrl(): string {
  const envUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/$/, '');
  if (envUrl) return envUrl.endsWith('/api') ? envUrl : `${envUrl}/api`;
  const hostUri = (Constants.expoConfig as { hostUri?: string } | undefined)?.hostUri || '';
  const host = hostUri.split(':')[0];
  if (host) return `http://${host}:5001/api`;
  return '';
}

export const BASE_URL = resolveBaseUrl();

const API: AxiosInstance = axios.create({
  baseURL: BASE_URL || undefined,
  timeout: DEFAULT_TIMEOUT,
});

API.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) {
    config.headers = config.headers ?? {};
    (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }
  return config;
});

/** Registered by app/_layout.tsx so a 401 can send the user to the login screen. */
let onUnauthorized: (() => void) | null = null;
export const setOnUnauthorized = (cb: (() => void) | null) => {
  onUnauthorized = cb;
};

interface ApiErrorShape {
  message?: string;
  config?: { url?: string };
  response?: { status?: number; data?: { message?: string; error?: string } };
}

// An expired/invalid token sends the user back to login instead of leaving
// screens half-broken (mirrors the website's api.ts interceptor).
API.interceptors.response.use(
  (response) => response,
  async (error: ApiErrorShape) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url || '';
    if (status === 401 && (await getToken()) && !url.startsWith('/auth/')) {
      await clearSession();
      onUnauthorized?.();
    }
    return Promise.reject(error);
  },
);

/** Human-readable message from an API error (same wording as the website). */
export const apiError = (error: unknown, fallback = 'Something went wrong. Please try again.'): string => {
  const err = error as ApiErrorShape;
  if (!err?.response) {
    const msg = err?.message || '';
    if (msg === 'Network Error' || msg === 'Network request failed' || !BASE_URL) {
      return 'Cannot reach the server. Check that the backend is running.';
    }
    return fallback;
  }
  const data = err.response.data;
  return data?.message || data?.error || fallback;
};

export default API;
