import Anthropic from '@anthropic-ai/sdk';
import type { EngineStatus } from '../types';
import type { Db } from '../store/db';
import { config } from '../config';
import { log } from '../log';

/**
 * The one door to the LLM. The key belongs to a person, so every call is priced from the
 * tokens actually used and nothing is sent once the day's budget is spent. Each caller has a
 * plan for a null answer, so the site works the same without a key, just with plainer words.
 */
export type Purpose = 'commentary' | 'moderation' | 'ask' | 'summary';

/** Dollars per million tokens (input, output), from the provider's price list. Unknown models are priced high to stay safe. */
const PRICES: [RegExp, number, number][] = [[/haiku-5-5/, 0.1, 0.5], [/haiku/, 1, 5], [/sonnet/, 3, 15], [/./, 15, 75]];
/** Commentary is the bulk of the spend, so it stops first and leaves room for fans' questions and chat. */
const SHARE: Record<Purpose, number> = { commentary: 0.75, summary: 0.9, ask: 0.95, moderation: 1 };

export class AiClient {
  private sdk: Anthropic | null;
  private price: [number, number];
  private day = today();
  private spent = 0;
  private calls = 0;
  private unsaved = { usd: 0, calls: 0 };
  private running = 0;
  private failures = 0;
  private restUntil = 0;

  constructor(private db: Db, private settings = config.ai) {
    this.sdk = settings.key ? new Anthropic({ apiKey: settings.key, baseURL: settings.baseUrl, maxRetries: 0 }) : null;
    const [, input, output] = PRICES.find(([name]) => name.test(settings.model))!;
    this.price = [input / 1e6, output / 1e6];
  }

  /** Would a call for this purpose be made right now? */
  open(purpose: Purpose): boolean {
    this.rollDay();
    return !!this.sdk && Date.now() > this.restUntil && this.running < 6 && this.spent < this.settings.dailyBudgetUsd * SHARE[purpose];
  }

  /** The model's text, or null for any reason at all: no key, no budget, too slow, an error. Never throws. */
  async ask(purpose: Purpose, system: string, user: string, maxTokens: number, timeoutMs: number): Promise<string | null> {
    if (!this.sdk || !this.open(purpose)) return null;
    this.running += 1;
    // Assume the worst while it runs, so parallel calls cannot slip past the budget together.
    const worst = ((system.length + user.length) / 3) * this.price[0] + maxTokens * this.price[1];
    this.spent += worst;
    let cost = worst;
    try {
      const answer = await this.sdk.messages.create(
        { model: this.settings.model, max_tokens: maxTokens, thinking: { type: 'disabled' }, system, messages: [{ role: 'user', content: user }] },
        { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });
      const u = answer.usage;
      cost = (u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1) * this.price[0] + u.output_tokens * this.price[1];
      this.failures = 0;
      const text = answer.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
      return answer.stop_reason === 'end_turn' && text ? text : null;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status && status !== 200) cost = 0; // refused before any work was done, so nothing is charged
      this.failures += 1;
      // A wrong key or model will not fix itself in a second; a slow moment might.
      if (status === 401 || status === 403 || status === 404 || status === 400) this.restUntil = Date.now() + 10 * 60_000;
      else if (this.failures >= 4) this.restUntil = Date.now() + Math.min(600_000, 15_000 * 2 ** (this.failures - 4));
      if (this.failures <= 3 || this.failures % 20 === 0) log.warn('ai', `${purpose} call failed (${status ?? 'no answer'})`, status ? undefined : err);
      return null;
    } finally {
      this.running -= 1;
      this.spent += cost - worst;
      this.calls += 1;
      this.unsaved.usd += cost;
      this.unsaved.calls += 1;
    }
  }

  private rollDay() {
    if (this.day === today()) return;
    this.day = today();
    this.spent = 0;
    this.calls = 0;
  }

  /** The day's spend lives in the database too, so restarts and second servers share one budget. */
  async sync(): Promise<void> {
    this.rollDay();
    const add = this.unsaved;
    this.unsaved = { usd: 0, calls: 0 };
    try {
      const [row] = await this.db.query<{ usd: number; calls: number }>(`
        INSERT INTO ai_usage (day, calls, usd) VALUES ($1, $2, $3)
        ON CONFLICT (day) DO UPDATE SET calls = ai_usage.calls + $2, usd = ai_usage.usd + $3 RETURNING usd, calls`, [this.day, add.calls, add.usd]);
      this.spent = Math.max(this.spent, row.usd + this.unsaved.usd);
      this.calls = Math.max(this.calls, row.calls + this.unsaved.calls);
    } catch {
      this.unsaved.usd += add.usd;
      this.unsaved.calls += add.calls;
    }
  }
  get hasUnsaved() { return this.unsaved.calls > 0; }

  status(aiCommentaryPct: number): EngineStatus['ai'] {
    this.rollDay();
    const budget = this.settings.dailyBudgetUsd;
    return {
      enabled: !!this.sdk && Date.now() > this.restUntil, model: this.sdk ? this.settings.model : null, callsToday: this.calls,
      budgetUsedPct: budget ? Math.min(100, Math.round((this.spent / budget) * 1000) / 10) : 100, aiCommentaryPct,
    };
  }
}
const today = () => new Date().toISOString().slice(0, 10);
