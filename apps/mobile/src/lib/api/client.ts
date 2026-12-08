import { randomUUID } from 'expo-crypto';
import { API_BASE } from '../config';
import { secureStorage } from '../secureStorage';
import type { SessionTokens } from '../types';
import type { RequestOptions } from '@staydesk/api-client';

const TOKEN_KEY = 'staydesk_token';
const REFRESH_KEY = 'staydesk_refresh';
const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  retryAfter?: number;

  constructor(message: string, status: number, extra: { code?: string; requestId?: string; retryAfter?: number } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = extra.code;
    this.requestId = extra.requestId;
    this.retryAfter = extra.retryAfter;
  }

  get isNetwork() {
    return this.status === 0;
  }
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let onSessionExpired: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

export async function loadStoredSession(): Promise<boolean> {
  [accessToken, refreshToken] = await Promise.all([secureStorage.get(TOKEN_KEY), secureStorage.get(REFRESH_KEY)]);
  return Boolean(accessToken || refreshToken);
}

export async function storeSession(tokens: Partial<SessionTokens>) {
  if (tokens.token) {
    accessToken = tokens.token;
    await secureStorage.set(TOKEN_KEY, tokens.token);
  }
  if (tokens.refreshToken) {
    refreshToken = tokens.refreshToken;
    await secureStorage.set(REFRESH_KEY, tokens.refreshToken);
  }
}

export async function clearStoredSession() {
  accessToken = null;
  refreshToken = null;
  await Promise.all([secureStorage.remove(TOKEN_KEY), secureStorage.remove(REFRESH_KEY)]);
}

export const getRefreshToken = () => refreshToken;

export const newIdempotencyKey = () => randomUUID();

function buildUrl(path: string, query?: RequestOptions['query']) {
  const params = Object.entries(query ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return `${API_BASE}${path}${params.length ? `?${params.join('&')}` : ''}`;
}

async function send(url: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your internet connection and try again.', 0);
  } finally {
    clearTimeout(timer);
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status})`;
  let code: string | undefined;
  let requestId: string | undefined;
  try {
    const data = await res.json();
    message = data.error || data.message || message;
    code = data.code;
    requestId = data.requestId;
  } catch {
    // Non-JSON error body: keep the generic message.
  }
  const retryAfter = Number(res.headers.get('Retry-After')) || undefined;
  return new ApiError(message, res.status, { code, requestId, retryAfter });
}

async function expireSession() {
  await clearStoredSession();
  onSessionExpired?.();
}

// One refresh at a time; concurrent expired requests share the same attempt.
function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      if (!refreshToken) return false;
      try {
        const res = await send(buildUrl('/auth/refresh'), { method: 'POST', body: { refreshToken }, auth: false });
        if (res.ok) {
          await storeSession(await res.json());
          return true;
        }
        // Only a definitive rejection ends the session; 429/5xx keep it for a later retry.
        if (res.status === 401 || res.status === 403) await expireSession();
        return false;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function resolveAuthFailure(res: Response, url: string, options: RequestOptions): Promise<Response> {
  if (res.status !== 401 || options.auth === false) return res;
  const error = await toApiError(res.clone());
  if (error.code === 'token_expired') {
    return (await refreshSession()) ? send(url, options) : res;
  }
  if (error.message.startsWith('Session expired')) await expireSession();
  return res;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = buildUrl(path, options.query);
  const res = await resolveAuthFailure(await send(url, options), url, options);
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

export async function download(path: string, query?: RequestOptions['query']): Promise<Response> {
  const url = buildUrl(path, query);
  const options: RequestOptions = {};
  const res = await resolveAuthFailure(await send(url, options), url, options);
  if (!res.ok) throw await toApiError(res);
  return res;
}
