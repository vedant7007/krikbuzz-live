const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:4000';

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('krikbuzz_token');
}

function getHeaders(): HeadersInit {
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

async function fetchAPI<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...getHeaders(), ...options?.headers },
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(error.error || `HTTP ${res.status}`);
  }

  return res.json();
}

// Auth
export async function signup(email: string, password: string, name: string) {
  const data = await fetchAPI<{ token: string; user: any }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, name }),
  });
  localStorage.setItem('krikbuzz_token', data.token);
  localStorage.setItem('krikbuzz_user', JSON.stringify(data.user));
  return data;
}

export async function login(email: string, password: string) {
  const data = await fetchAPI<{ token: string; user: any }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  localStorage.setItem('krikbuzz_token', data.token);
  localStorage.setItem('krikbuzz_user', JSON.stringify(data.user));
  return data;
}

export function logout() {
  localStorage.removeItem('krikbuzz_token');
  localStorage.removeItem('krikbuzz_user');
}

export function getCurrentUser() {
  if (typeof window === 'undefined') return null;
  const user = localStorage.getItem('krikbuzz_user');
  return user ? JSON.parse(user) : null;
}

export function isLoggedIn(): boolean {
  return !!getToken();
}

// Matches
export async function getMatches() {
  return fetchAPI<{ matches: any[] }>('/api/matches');
}

export async function getMatch(id: string) {
  return fetchAPI<{ match: any; scorecard: any[] }>(`/api/matches/${id}`);
}

export async function getBalls(matchId: string, since: number = 0) {
  return fetchAPI<{ balls: any[] }>(`/api/matches/${matchId}/balls?since=${since}`);
}

export async function getScorecard(matchId: string) {
  return fetchAPI<any>(`/api/matches/${matchId}/scorecard`);
}

export async function getLeaderboard(matchId: string) {
  return fetchAPI<{ leaderboard: any[] }>(`/api/matches/${matchId}/leaderboard`);
}

// Predictions
export async function makePrediction(matchId: string, innings: number, over: number, bucket: string) {
  return fetchAPI<{ prediction: any }>(`/api/matches/${matchId}/predictions`, {
    method: 'POST',
    body: JSON.stringify({ innings, over, bucket }),
  });
}

export async function getMyPredictions(matchId: string) {
  return fetchAPI<{ predictions: any[] }>(`/api/matches/${matchId}/predictions/my`);
}

// Chat
export async function sendChatMessage(matchId: string, text: string) {
  return fetchAPI<{ message: any }>(`/api/matches/${matchId}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function getChatMessages(matchId: string, limit: number = 50) {
  return fetchAPI<{ messages: any[] }>(`/api/matches/${matchId}/chat?limit=${limit}`);
}

// Ask the Match
export async function askTheMatch(matchId: string, question: string) {
  return fetchAPI<{ answer: string }>(`/api/matches/${matchId}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

// WebSocket connection
export function createWebSocket(matchId: string, since: number = 0): WebSocket {
  const token = getToken();
  let url = `${WS_URL}/ws?matchId=${matchId}&since=${since}`;
  if (token) url += `&token=${token}`;
  return new WebSocket(url);
}

export { API_URL, WS_URL };
