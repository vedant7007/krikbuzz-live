import type { Delivery } from '../types';
import type { GameState } from '../engine/reducer';
import type { Extras } from '../feed';
import type { Audience } from '../audience';
import type { AiClient } from './client';
import { describeBall, type BallFacts } from './describe';
import { templateLine } from './templates';
import { summaryOf } from './summary';
import { inventedNumbers, playersIn, strangers, tidy, wordCount } from './validate';

const SYSTEM = `You are a cricket commentator writing one line for one ball of a T20 match between two invented teams.
You get the facts of the ball as JSON. Write a single lively, natural sentence or two, 8 to 24 words in total.
Rules:
- Use only the facts given. Do not add numbers, names, records, history, weather or crowd figures.
- Call players by surname. Say what the ball did and what the batter did.
- Never say a batter is out unless "wicket" is present, and never call it a four or a six unless "result" says so.
- "extras" are not runs for the batter. "batterNow" and "score" already include this ball. Mention the score only if it matters.
- Plain text only: no quotes, no emojis, no dashes, no hashtags.`;

/** Ways of saying somebody is out. "Out" alone is not one: batters stride out and dig balls out all day. */
const FALL = /\b(dismissed|departs|caught|stumped|lbw|timber|walks back|run out|bowled (him|her|them)|cleaned up|(is|are|was|be|gets?|got|been|given|that's|he's) out)\b|\b(a|the|another|takes?|gets?|claims?) (big |huge |first |vital )?wicket\b(?! ?keeper)/;

/** Null when the line can be shown, otherwise the reason it cannot. */
export function problemWithLine(line: string, k: BallFacts): string | null {
  if (wordCount(line) > 30 || line.length > 220) return 'too long';
  if (wordCount(line) < 3) return 'too short';
  if (inventedNumbers(line, JSON.stringify(k)).length) return 'a number that is not in the facts';
  const present = [k.bowler, k.batter, k.nonStriker, k.wicket?.batter, k.wicket?.fielder];
  if (playersIn(line).some((p) => !present.includes(p))) return 'a player who was not involved';
  if (strangers(line).length) return 'an unknown name';
  const said = line.toLowerCase();
  if (!k.wicket && (FALL.test(said) || /\bOUT\b/.test(line))) return 'a wicket that did not fall';
  if (k.wicket && !/\b(out|wicket|gone|goes|bowled|caught|catch|taken|takes|stumped|stumps|lbw|departs|dismissed|falls|trapped|edge\w*|nick\w*|holds)\b/.test(said)) return 'no mention of the wicket';
  if (k.runsOffBat !== 6 && /\b(six|maximum)\b/.test(said) && !/6/.test(`${k.score} ${k.batterNow.runs}`)) return 'a six that was not hit';
  if (k.runsOffBat !== 6 && /\b(for six|maximum|into the (crowd|stands))\b/.test(said)) return 'a six that was not hit';
  if (k.runsOffBat !== 4 && k.extras < 4 && /\b(for four|boundary!)/.test(said)) return 'a four that was not hit';
  return null;
}

export class Commentator implements Extras {
  private inFlight = 0;
  private recent: boolean[] = [];   // was each of the last 200 lines written by the LLM?
  onWicket: (d: Delivery, facts: BallFacts) => void = () => undefined;

  constructor(private ai: AiClient, private audience: Audience) {}

  aiPct() { return this.recent.length ? Math.round((this.recent.filter(Boolean).length / this.recent.length) * 100) : 0; }
  private count(byAi: boolean) { this.recent = [...this.recent.slice(-199), byAi]; }

  /** The LLM is only worth paying for while somebody is there to read it. */
  lineNow(after: GameState, d: Delivery): string | null {
    if (this.inFlight < 2 && this.audience.present(60_000) && this.ai.open('commentary')) return null;
    this.count(false);
    return templateLine(after, d);
  }

  async lineLater(after: GameState, d: Delivery): Promise<{ text: string; source: 'ai' | 'template' }> {
    this.inFlight += 1;
    try {
      const facts = describeBall(after, d);
      const answer = await this.ai.ask('commentary', SYSTEM, JSON.stringify(facts), 80, 2500);
      const text = answer && tidy(answer);
      if (text && !problemWithLine(text, facts)) {
        this.count(true);
        return { text, source: 'ai' };
      }
    } finally {
      this.inFlight -= 1;
    }
    this.count(false);
    return { text: templateLine(after, d), source: 'template' };
  }

  summary(after: GameState, innings: 1 | 2) { return summaryOf(this.audience.present(60_000) ? this.ai : null, after, innings); }
  wicket(d: Delivery, after: GameState) { this.onWicket(d, describeBall(after, d)); }
}
