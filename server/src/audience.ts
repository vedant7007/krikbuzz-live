/**
 * Is anyone there? Health checks and our own keep-alive do not count, only sockets and real requests.
 * The answer decides two things: whether writes go straight to the database, and whether the LLM is used.
 */
export class Audience {
  private lastSeen = Date.now();
  private others = new Map<string, { at: number; lastSeen: number; viewers: number }>(); // servers sharing the bus
  sockets: () => number = () => 0;
  /** Called when somebody turns up after a quiet spell. */
  onWake: () => void = () => undefined;

  constructor(private idleAfterMs: number) {}

  touch() {
    const wasIdle = !this.present(this.idleAfterMs);
    this.lastSeen = Date.now();
    if (wasIdle) this.onWake();
  }

  hear(server: string, lastSeen: number, viewers: number) {
    const wasIdle = !this.present(this.idleAfterMs);
    this.others.set(server, { at: Date.now(), lastSeen, viewers });
    if (wasIdle && this.present(this.idleAfterMs)) this.onWake();
  }

  /** A socket open here or on another server, or a request within the window. */
  present(windowMs = this.idleAfterMs): boolean {
    this.forget();
    const since = Date.now() - windowMs;
    return this.sockets() > 0 || this.lastSeen > since || [...this.others.values()].some((o) => o.viewers > 0 || o.lastSeen > since);
  }

  viewers(): number {
    this.forget();
    return this.sockets() + [...this.others.values()].reduce((n, o) => n + o.viewers, 0);
  }
  get seenAt() { return this.lastSeen; }

  private forget() {
    for (const [id, o] of this.others) if (Date.now() - o.at > 15_000) this.others.delete(id);
  }
}
