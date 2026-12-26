import { describe, expect, it } from 'vitest';
import { playGame } from '../scripts/simulate-games';
import { applyDelivery, startGame } from '../src/engine/reducer';
import { problemWithLine } from '../src/ai/commentary';
import { describeBall } from '../src/ai/describe';
import { TEMPLATE_COUNT, templateLine } from '../src/ai/templates';
import { inventedNumbers, numbersIn, playersIn, strangers } from '../src/ai/validate';
import { localVerdict } from '../src/ai/moderation';
import { templateHighlights } from '../src/ai/summary';
import { answerIsGrounded, withoutClaims } from '../src/ai/ask';
import { directAnswer } from '../src/ai/direct';
import { factsOf } from '../src/ai/facts';
import { cardOf } from '../src/engine/reducer';
import { MatchModel } from '../src/model';
import { RateLimiter } from '../src/limits';
import { isPushService } from '../src/push';

describe('commentary templates', () => {
  const lines: { text: string; problem: string | null }[] = [];
  for (let g = 1; g <= 30; g++) {
    let s = startGame(g);
    for (const d of playGame(g, g * 17).balls) {
      s = applyDelivery(s, d);
      const text = templateLine(s, d);
      lines.push({ text, problem: problemWithLine(text, describeBall(s, d)) });
    }
  }
  it('has more than 50 patterns and rarely repeats itself', () => {
    expect(TEMPLATE_COUNT).toBeGreaterThan(50);
    expect(new Set(lines.map((l) => l.text)).size / lines.length).toBeGreaterThan(0.7);
    const twins = lines.filter((l, i) => l.text === lines[i - 1]?.text).length;
    expect(twins / lines.length).toBeLessThan(0.01);
  });
  it('is held to the same rules as the LLM', () => {
    // A spin of phrase such as "digs it out" must not be mistaken for a wicket.
    expect(lines.filter((l) => l.problem)).toEqual([]);
  });
  it('is clean text', () => {
    for (const { text } of lines) {
      expect(text).toMatch(/^[A-Z].*[.!]$/);
      expect(text).not.toMatch(/undefined|null|NaN|\u2014|\u2013| {2}|[.!] [a-z]/);
    }
  });
});

describe('the check on LLM commentary', () => {
  const { balls } = playGame(1, 5);
  let s = startGame(1);
  const seen = balls.map((d) => { s = applyDelivery(s, d); return { d, k: describeBall(s, d) }; });
  const single = seen.find((x) => x.d.runs === 1 && !x.d.wicket && x.d.legal && x.k.batterNow.runs < 40 && !x.k.score.includes('6'))!.k;
  const six = seen.find((x) => x.d.runs === 6)!.k;
  const out = seen.find((x) => x.d.wicketType === 'caught')!.k;
  const last = (n: string) => n.split(' ').slice(1).join(' ');
  it('accepts lines that stick to the facts', () => {
    expect(problemWithLine(`${last(single.batter)} works ${last(single.bowler)} away and strolls through for one.`, single)).toBeNull();
    expect(problemWithLine(`${last(six.batter)} launches ${last(six.bowler)} into the crowd for six!`, six)).toBeNull();
    expect(problemWithLine(`${last(out.wicket!.batter)} is caught by ${last(out.wicket!.fielder!)} and has to go.`, out)).toBeNull();
  });
  it('rejects invented numbers, players, wickets and boundaries', () => {
    expect(problemWithLine(`${last(single.batter)} moves to 987 with that.`, single)).toMatch(/number/);
    expect(problemWithLine(`${last(single.batter)} plays it like Kohli used to.`, single)).toMatch(/name/);
    expect(problemWithLine(`Omkar Bhosle and Joel Pinto and Rudra Kamat all smile at that.`, single)).toMatch(/player/);
    expect(problemWithLine(`${last(single.batter)} is dismissed, what a moment.`, single)).toMatch(/wicket/);
    expect(problemWithLine('Over the deep midwicket boundary, and it is one more.', single)).toMatch(/rope/);
    expect(problemWithLine(`${last(six.batter)} puts it over the rope.`, six)).toBeNull();
    expect(problemWithLine(`${last(single.batter)} is off the mark.`, { ...single, batterNow: { runs: 8, balls: 9 } })).toMatch(/off the mark/);
    expect(problemWithLine(`${last(single.batter)} sends it into the stands.`, single)).toMatch(/six/);
    expect(problemWithLine(`A quiet moment there in the middle of it.`, out)).toMatch(/wicket/);
    expect(problemWithLine('word '.repeat(40), single)).toMatch(/long/);
  });
  it('reads numbers in words too', () => {
    expect(numbersIn('Four sixes and a fifty, 12.5 an over')).toEqual([12.5, 4, 6, 50]);
    expect(inventedNumbers('needs 30 off twelve', '{"need":30,"balls":12}')).toEqual([]);
    expect(inventedNumbers('needs 31', '{"need":30}')).toEqual([31]);
    expect(playersIn("D'Costa to Varde's right")).toEqual(["Neel D'Costa", 'Ishaan Varde']);
    expect(strangers('He bats like Tendulkar for the Comets')).toEqual(['Tendulkar']);
  });
});

describe('chat moderation without the LLM', () => {
  const bad = ['fuck you', 'F.U.C.K off', 'f u c k this', 'fuuuuck', 'sh1t umpire', 'b*tch', 'f**k', 'You are an idiot', 'ur so dumb', 'I hate you', 'kill yourself', 'i will kill you', 'madarchod', 'm@d@rch0d',
    'bhenchod umpire', 'chutiya hai kya', 'ch00tiya', 'teri maa ki', 'gandu', 'bsdk', 'you stupid moron', 'send nudes', 'call me 9876543210', '+91 98765 43210', 'visit http://spam.xyz', 'free-bets.com now', 'join my telegram channel',
    'a$$hole', 'चूतिया', 'harami saala', 'muslims are terrorists', 'go die', 'shut up', 'lanja kodaka', 'You are a worthless piece of garbage, go away'];
  const good = ['What a shot by Varde!', 'Kill the run rate now', 'He smashed it, class hit', 'Gandhi stadium vibes', 'assassin of a bowler', 'cocktail party', 'that was a killer ball', '1 2 4 6 1 1 4 0 0 1 4 6',
    'SIXXXXXXXXX', 'We will beat you tonight', 'stupid shot from Kamat', 'He is out.in the deep again', 'bhai kya shot tha', 'aaj to maza aa gaya', 'lofted over cover, bat pad', 'mutton biryani and chutney',
    'Shoot, dropped it', 'hello 1798288180926', 'test message 1798288180', 'load test #4411', 'they were 45-3 then 120-4 200-5', 'I would die for this team', 'Imran Kazi you beauty', 'I am dying of tension', 'chod do yaar, next ball', 'Sunni and Shia fans both here', 'मज़ा आ गया भाई', 'ధన్యవాదాలు'];
  it.each(bad)('blocks %s', (t) => expect(localVerdict(t)).not.toBeNull());
  it.each(good)('allows %s', (t) => expect(localVerdict(t)).toBeNull());
});

describe('ask', () => {
  const m = new MatchModel('demo');
  for (const d of playGame(1, 5).balls.slice(0, 190)) m.addBall(d);
  const f = factsOf(m);
  const json = JSON.stringify(f);
  it('answers common questions with the right numbers', () => {
    expect(directAnswer('What is the score?', f)).toContain(f.now.score);
    expect(directAnswer('How many runs has Kabir Malhotra scored?', f)).toContain(`${f.innings[0].batting.find((b) => b.name === 'Kabir Malhotra')!.runs} runs`);
    expect(directAnswer('what is the target', f)).toContain(String(f.now.target));
    expect(directAnswer('How many runs came in the last over?', f)).toMatch(/^The last completed over, over \d+, went for \d+ runs?/);
    expect(directAnswer('score kya hai', f)).toContain(f.now.score);
  });
  it('never uses a number that is not in the facts', () => {
    for (const q of ['score', 'top scorer', 'best bowler', 'run rate', 'required rate', 'most sixes', 'partnership', 'last wicket', 'extras', 'who is winning', 'how is Rane doing', 'last ball', 'biggest over', 'balls left']) {
      const a = directAnswer(q, f);
      expect(a, q).toBeTruthy();
      expect(inventedNumbers(a!, json), `${q}: ${a}`).toEqual([]);
    }
  });
  it.each(['How many runs did Virat Kohli score?', 'What is the weather?', 'Who won the 2011 world cup?', 'Who won the toss?', 'Who is the captain?', 'what is 2+2', 'What was the score in the football match?', 'How many runs did Teja score off Rane?', 'runs scored in powerplay'])('does not guess at: %s', (q) => expect(directAnswer(q, f)).toBeNull());
  it('throws away LLM answers with invented numbers or people', () => {
    expect(answerIsGrounded(`They are ${f.now.score}.`, json, 'score')).toBe(true);
    expect(answerIsGrounded('Varde averages 9999 in this format.', json, 'average?')).toBe(false);
    expect(answerIsGrounded('He is not as good as Sachin.', json, 'q')).toBe(false);
    expect(answerIsGrounded('CANNOT', json, 'q')).toBe(false);
    expect(answerIsGrounded('Yes, he scored 777 runs.', json, 'did he score 777?')).toBe(false);
    expect(answerIsGrounded('No, he has not scored 777 runs.', json, 'did he score 777?')).toBe(true);
  });
  it('drops opinions the number check cannot see', () => {
    expect(withoutClaims('Khot conceded 19 runs in his over. That matters because it was the only big over.')).toBe('Khot conceded 19 runs in his over.');
    expect(withoutClaims('It was the turning point.')).toBe('');
    expect(withoutClaims('Khot has gone for 19 in his over, which matters because the chase is close.')).toBe('Khot has gone for 19 in his over.');
  });
  it('writes three grounded highlights', () => {
    const card = cardOf(m.state.innings[0]);
    const h = templateHighlights(card);
    expect(h).toHaveLength(3);
    expect(inventedNumbers(h.join(' ').replace(/Over \d+/, ''), JSON.stringify(card))).toEqual([]);
  });
});

describe('rate limiter', () => {
  it('slides: the sixth in ten seconds waits, and only as long as it must', async () => {
    let now = 1_000_000;
    const l = new RateLimiter(null, () => now);
    for (let i = 0; i < 5; i++) { expect((await l.hit('a', 5, 10_000)).ok).toBe(true); now += 1000; }
    expect(await l.hit('a', 5, 10_000)).toEqual({ ok: false, retryAfter: 5 });
    expect((await l.hit('b', 5, 10_000)).ok).toBe(true);
    now += 5001;
    expect((await l.hit('a', 5, 10_000)).ok).toBe(true);
    expect((await l.hit('a', 5, 10_000)).ok).toBe(false);
  });
});

it('push only goes to real push services', () => {
  expect(isPushService('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
  expect(isPushService('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8080/x', 'https://a@fcm.googleapis.com/', 'nonsense']) expect(isPushService(bad), bad).toBe(false);
});
