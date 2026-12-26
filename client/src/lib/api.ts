import type { Bucket, ChatMessage, EngineStatus, GameResult, LeaderRow, MatchState, Prediction, User } from './types';

export const MATCH_ID = 'demo';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public retryAfter?: number) {
    super(message);
  }
}

/** The session lives in an httpOnly cookie, so no token is ever readable by page scripts. */
async function call<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'No connection to the match server. Check your internet and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : 'The match server could not handle that. Try again in a moment.';
    throw new ApiError(res.status, message, data?.code, Number(res.headers.get('Retry-After')) || undefined);
  }
  return data as T;
}

const match = `/matches/${MATCH_ID}`;

export const api = {
  state: (signal?: AbortSignal) => call<MatchState>(`${match}/state`, { signal }),
  games: () => call<{ games: GameResult[] }>(`${match}/games`),
  leaderboard: (scope: 'all' | 'game') => call<{ leaderboard: LeaderRow[] }>(`${match}/leaderboard?scope=${scope}`),
  status: () => call<EngineStatus>('/status'),

  me: () => call<{ user: User | null }>('/auth/me'),
  login: (body: { email: string; password: string }) => call<{ user: User }>('/auth/login', { method: 'POST', body }),
  signup: (body: { email: string; password: string; name: string }) => call<{ user: User }>('/auth/signup', { method: 'POST', body }),
  logout: () => call<unknown>('/auth/logout', { method: 'POST', body: {} }),
  logoutEverywhere: () => call<unknown>('/auth/logout-everywhere', { method: 'POST', body: {} }),

  myPredictions: () => call<{ predictions: Prediction[] }>(`${match}/predictions/me`),
  predict: (body: { innings: number; over: number; bucket: Bucket }) => call<{ prediction: Prediction }>(`${match}/predictions`, { method: 'POST', body }),
  chat: (text: string) => call<{ message: ChatMessage }>(`${match}/chat`, { method: 'POST', body: { text } }),
  ask: (question: string) => call<{ answer: string; source: 'data' | 'ai' | 'refusal' }>(`${match}/ask`, { method: 'POST', body: { question } }),
  simulate: (outcome?: string) => call<unknown>(`${match}/simulate`, { method: 'POST', body: outcome ? { outcome } : {} }),

  pushKey: () => call<{ key: string }>('/push/key'),
  pushSubscribe: (subscription: PushSubscriptionJSON) => call<unknown>('/push/subscribe', { method: 'POST', body: { subscription } }),
  pushUnsubscribe: (endpoint: string) => call<unknown>('/push/subscribe', { method: 'DELETE', body: { endpoint } }),
  pushTest: (endpoint: string) => call<unknown>('/push/test', { method: 'POST', body: { endpoint } }),
};
