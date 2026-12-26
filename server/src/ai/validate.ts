import { ALL_PLAYERS } from '../engine/teams';

/**
 * The check between the LLM and the fans. A model can be told not to invent numbers; this
 * makes sure of it. Text that fails is thrown away and a template or a refusal is used.
 */
const WORDS: Record<string, number> = {
  zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, century: 100,
};

/** Every number in a text, whether in figures or words. "one" is left out: it is mostly not a number ("one to remember"). */
export function numbersIn(text: string): number[] {
  const figures = [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  const words = [...text.toLowerCase().matchAll(/[a-z]+/g)].flatMap(([w]) => {
    const n = WORDS[w] ?? WORDS[w.replace(/(es|s)$/, '')];
    return n === undefined ? [] : [n];
  });
  return [...figures, ...words];
}

/** Numbers in `text` that are nowhere in `allowed`. Rounding a rate to fewer decimals is fine. */
export function inventedNumbers(text: string, allowed: string): number[] {
  const known = numbersIn(allowed);
  const set = new Set(known.flatMap((n) => [n, Math.round(n * 10) / 10, ...(Number.isInteger(n) ? [] : [Math.round(n)])]));
  return numbersIn(text).filter((n) => !set.has(n));
}

const NAME_PARTS = new Map<string, string[]>(); // "varde" -> ["Ishaan Varde"]
for (const { player } of ALL_PLAYERS) for (const part of player.name.toLowerCase().split(' ')) NAME_PARTS.set(part, [...(NAME_PARTS.get(part) ?? []), player.name]);

/** Players named in a text, by first name, surname or both. */
export function playersIn(text: string): string[] {
  const words = text.toLowerCase().replace(/’/g, "'").replace(/'s\b/g, '').match(/[a-z']+/g) ?? [];
  return [...new Set(words.flatMap((w) => NAME_PARTS.get(w) ?? []))];
}

const CAPITALS = new Set(['Golconda', 'Comets', 'Konkan', 'Tides', 'GOL', 'KON', 'Deccan', 'Oval', 'Hyderabad', 'I', 'LBW', 'DRS',
  'FOUR', 'SIX', 'OUT', 'WICKET', 'GONE', 'BOWLED', 'CAUGHT', 'TV']);
/** Capitalised words in mid-sentence that are not players, teams or shouts: usually a real person or place that was made up. */
export function strangers(text: string): string[] {
  const clean = text.replace(/’/g, "'");
  return [...clean.matchAll(/(?<=[a-z,;]["')]?\s)([A-Z][A-Za-z']+)/g)].map((m) => m[1].replace(/'s$/, ''))
    .filter((w) => !CAPITALS.has(w) && !NAME_PARTS.has(w.toLowerCase()));
}

export const wordCount = (text: string) => text.trim().split(/\s+/).length;
/** Tidies model output: one line, no quotes or markdown around it, no long dashes. */
export const tidy = (text: string) => text.replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().replace(/^["'“]|["'”]$/g, '').trim();
