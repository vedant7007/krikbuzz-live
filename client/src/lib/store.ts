import { useSyncExternalStore } from 'react';
import { api, ApiError, MATCH_ID } from './api';
import type { Delivery, MatchState, Prediction, Score, ServerMessage, TeamId, User } from './types';

export type Link = 'connecting' | 'live' | 'catching-up' | 'reconnecting' | 'offline';

export interface Live {
  ready: boolean;                 // we have something to show
  failed: string | null;          // first load failed and nothing is cached
  state: MatchState | null;
  link: Link;
  savedAt: string | null;         // set when what is on screen came from this device, not the server
  caughtUp: number;               // balls replayed by the last reconnect
  user: User | null | undefined;  // undefined = not known yet
  predictions: Prediction[];
  lastEvent: { id: number; delivery: Delivery } | null;
  cheers: { GOL: number; KON: number; at: number };
}

const SAVE_KEY = 'kb:last-state';

const initial: Live = {
  ready: false, failed: null, state: null, link: 'connecting', savedAt: null, caughtUp: 0,
  user: undefined, predictions: [], lastEvent: null, cheers: { GOL: 0, KON: 0, at: 0 },
};

/**
 * One store for the whole site. It owns the socket, so moving between pages never drops the match.
 *
 * Recovery rule: `seq` is the last ball applied. After any break we reconnect with ?since=seq,
 * the server sends every missed ball in order and only then goes live. A ball at or below `seq`
 * is ignored, so nothing can be shown twice.
 */
class MatchStore {
  private live: Live = initial;
  private subs = new Set<() => void>();
  private ws: WebSocket | null = null;
  private seq = 0;               // last ball accepted from the network
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private started = false;
  private heldOffline = false;   // the "drop my connection" demo
  private animators = new Set<(d: Delivery) => number>();
  private cheerSubs = new Set<(team: TeamId, n: number) => void>();
  private pending: ReturnType<typeof setTimeout>[] = [];

  get = () => this.live;
  subscribe = (fn: () => void) => { this.subs.add(fn); return () => { this.subs.delete(fn); }; };
  private set(patch: Partial<Live>) { this.live = { ...this.live, ...patch }; this.subs.forEach(f => f()); }
  private setState(patch: Partial<MatchState>) { if (this.live.state) this.set({ state: { ...this.live.state, ...patch } }); }

  /** The 3D ground registers here. It starts the ball and tells us how long until bat meets ball, so the score never spoils the shot. */
  onDelivery(fn: (d: Delivery) => number) { this.animators.add(fn); return () => { this.animators.delete(fn); }; }
  onCheer(fn: (team: TeamId, n: number) => void) { this.cheerSubs.add(fn); return () => { this.cheerSubs.delete(fn); }; }

  start() {
    if (this.started) return;
    this.started = true;
    this.firstPaint();
    void this.refreshUser();
    addEventListener('online', () => this.reconnectNow());
    addEventListener('offline', () => this.set({ link: 'offline' }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save();
      else if (!this.ws || this.ws.readyState > WebSocket.OPEN) this.reconnectNow();
    });
    addEventListener('pagehide', () => this.save());
  }

  private firstPaint() {
    // 1. The server puts the current state in the page, so the score is there before any request.
    const embedded = document.getElementById('kb-state')?.textContent;
    if (embedded) {
      try { this.adopt(JSON.parse(embedded) as MatchState); } catch { /* fall through to the request */ }
    }
    // 2. Otherwise show what this device saw last while we ask.
    if (!this.live.state) {
      try {
        const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as { at: string; state: MatchState } | null;
        if (saved?.state?.score) this.set({ ready: true, state: saved.state, savedAt: saved.at });
      } catch { /* storage can be blocked or stale */ }
    }
    void this.load();
  }

  private adopt(state: MatchState) {
    this.pending.forEach(clearTimeout);
    this.pending = [];
    this.seq = Math.max(this.seq, state.seq);
    this.set({ ready: true, failed: null, savedAt: null, state });
  }

  private async load() {
    // Embedded state can be a few minutes old when the page came from the offline cache, so always confirm it.
    if (this.live.state && !this.live.savedAt && Date.now() - Date.parse(this.live.state.serverTime) < 20_000) return this.connect();
    try {
      this.adopt(await api.state());
      this.connect();
    } catch (e) {
      const offline = !navigator.onLine;
      this.set({ link: offline ? 'offline' : 'reconnecting', failed: this.live.state ? null : (e as ApiError).message,
        savedAt: this.live.savedAt ?? this.live.state?.serverTime ?? null });
      this.retry(() => void this.load());
    }
  }

  retryNow = () => { clearTimeout(this.timer); this.attempts = 0; void this.load(); };

  private retry(fn: () => void) {
    clearTimeout(this.timer);
    const wait = Math.min(15_000, 600 * 2 ** this.attempts++) * (0.7 + Math.random() * 0.6); // jitter, so fans do not all return at once
    this.timer = setTimeout(fn, wait);
  }

  private connect() {
    if (this.heldOffline) return;
    clearTimeout(this.timer);
    const base = process.env.NEXT_PUBLIC_WS_ORIGIN || location.origin.replace(/^http/, 'ws');
    const ws = new WebSocket(`${base}/ws?matchId=${MATCH_ID}&since=${this.seq}`);
    this.ws = ws;
    if (this.attempts > 0) this.set({ link: 'catching-up' });
    ws.onmessage = e => { if (ws === this.ws) this.receive(JSON.parse(e.data as string) as ServerMessage); };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.ws = null;
      if (this.heldOffline) return;
      this.set({ link: navigator.onLine ? 'reconnecting' : 'offline' });
      this.retry(() => this.connect());
    };
  }

  private reconnectNow() {
    if (this.heldOffline || !this.started) return;
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.attempts = Math.max(1, this.attempts);
    if (this.live.state && !this.live.savedAt) this.connect(); else void this.load();
  }

  /** Used by the "How it works" page: cut the line for real, then come back and catch up. */
  dropConnection() {
    this.heldOffline = true;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.set({ link: 'offline', caughtUp: 0 });
  }
  restoreConnection() { this.heldOffline = false; this.attempts = 1; this.connect(); }
  lastSeq = () => this.seq;

  private receive(m: ServerMessage) {
    switch (m.type) {
      case 'hello':
        this.setState({ viewers: m.viewers });
        break;
      case 'replayed':
        this.attempts = 0;
        this.set({ link: 'live', caughtUp: m.count, savedAt: null });
        break;
      case 'ball': {
        if (m.seq <= this.seq) return;
        this.seq = m.seq;
        const { type, score, replay, sentAt, ...delivery } = m; // what is left is exactly the stored delivery
        void type; void sentAt;
        if (this.live.link !== 'live' && !replay) this.set({ link: 'live' });
        let delay = 0;
        if (!replay && document.visibilityState === 'visible') this.animators.forEach(f => { delay = Math.max(delay, f(delivery)); });
        if (delay) this.pending.push(setTimeout(() => this.apply(delivery, score, false), Math.min(delay, 800)));
        else this.apply(delivery, score, !!replay);
        break;
      }
      case 'commentary': {
        const s = this.live.state;
        if (!s) return;
        // The line can arrive before the shot has finished on screen, so allow for the reveal delay.
        const put = () => {
          const st = this.live.state;
          if (st) this.setState({ deliveries: st.deliveries.map(d => (d.seq === m.ballSeq ? { ...d, commentary: m.text, commentarySource: m.source } : d)) });
        };
        if (s.deliveries.some(d => d.seq === m.ballSeq)) put(); else this.pending.push(setTimeout(put, 850));
        break;
      }
      case 'chat':
        if (this.live.state && !this.live.state.chat.some(c => c.id === m.message.id)) this.setState({ chat: [...this.live.state.chat, m.message].slice(-150) });
        break;
      case 'over_settled':
        this.setState({ leaderboard: m.leaderboard });
        if (this.live.user && this.live.predictions.some(p => !p.settled)) void this.refreshPredictions();
        break;
      case 'innings_summary':
        this.setState({ summaries: [...(this.live.state?.summaries ?? []).filter(x => !(x.game === m.game && x.innings === m.innings)), { game: m.game, innings: m.innings, highlights: m.highlights, source: m.source }] });
        break;
      case 'game_end':
        this.setState({ lastResult: m.result });
        break;
      case 'viewers':
        this.setState({ viewers: m.count });
        break;
      case 'cheer':
        this.set({ cheers: { GOL: m.GOL, KON: m.KON, at: Date.now() } });
        this.cheerSubs.forEach(f => { if (m.GOL) f('GOL', m.GOL); if (m.KON) f('KON', m.KON); });
        break;
    }
  }

  private apply(d: Delivery, score: Score, replay: boolean) {
    const s = this.live.state;
    if (!s) return;
    const newGame = d.game !== s.game;
    if (!newGame && s.deliveries.some(x => x.seq === d.seq)) return;
    this.set({
      state: {
        ...s, game: d.game, seq: d.seq, score,
        deliveries: newGame ? [d] : [...s.deliveries, d],
        summaries: newGame ? s.summaries.filter(x => x.game === d.game) : s.summaries,
      },
      lastEvent: replay ? this.live.lastEvent : { id: d.seq, delivery: d },
    });
    if (newGame && this.live.user) void this.refreshPredictions();
  }

  private save() {
    const { state, savedAt } = this.live;
    if (!state || savedAt) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ at: new Date().toISOString(), state: { ...state, chat: state.chat.slice(-20) } })); } catch { /* full or blocked */ }
  }

  cheer(team: TeamId) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'cheer', team })); }
  addChat(message: MatchState['chat'][number]) { this.receive({ type: 'chat', message }); }

  async refreshUser() {
    try { const { user } = await api.me(); this.set({ user }); if (user) void this.refreshPredictions(); } catch { this.set({ user: null, predictions: [] }); }
  }
  setUser(user: User | null) { this.set({ user, predictions: [] }); if (user) void this.refreshPredictions(); }
  async refreshPredictions() { try { this.set({ predictions: (await api.myPredictions()).predictions }); } catch { /* shown as empty */ } }
  addPrediction(p: Prediction) { this.set({ predictions: [...this.live.predictions, p] }); }
}

export const store = new MatchStore();

/** Subscribe a component to one slice of the store. The selector must return a stable reference for unchanged data. */
export function useLive<T>(select: (l: Live) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()), () => select(initial));
}
