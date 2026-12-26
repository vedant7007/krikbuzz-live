import type { Facts } from './facts';
import { ALL_PLAYERS } from '../engine/teams';

/**
 * Answers the questions fans ask most, straight from the facts: no LLM, no delay, no cost.
 * It is deliberately timid. If the question has a single word it does not know (a name, a
 * condition, another sport) it returns null and leaves the question to the LLM or a refusal.
 */
const KNOWN = new Set(`a about abhi all am an and any are aur at back ball balls bana banaye bande batao batsman batsmen batter batters batting bat been best better biggest big bola both boundaries boundary
bowl bowled bowler bowlers bowling by bye byes came can catch chahiye chal chance chances chase chasing club complete completed conceded concede crease current currently did dismissed
do does doing done dot each ek economy end ended extra extras face faced fall fallen far favourite fell figures final finished first five for four fours from full game games gave gaya gaye get gets give given go going gone got
had hai hain has have he her hey hi high highest hit hits his how hua hue hundred i in innings is it its jeet jeeta jeetega just ka kab kar karo kaun kaunsa ki kis kisne kitna kitne kitni ko kon konsa kya laga
last latest lead leader leaderboard leaders leading leaks left leg like lost made make makes many match matches me mera more most much my need needed needs next no nobody noball noballs not now number of off on one or our out over overs
par partner partners partnership per plays playing player players please points position prediction predictions predictor previous rahe raha rahi rate rates ratio remain remaining required requires result right run runs runrate rr rrr
sa sabse said say score scored scorecard scorer scorers scores scoring second see she should show side since six sixes sixer sixers so some spell stand stands standing standings state status still strike striker summary
take taken takes target team teams tell than thank thanks that the their them then there these they this till tie to today together ton top took total two up us use venue vs v versus was wala we were what whats when where which who whos whose
wicket wickets wide wides will win winner winning wins with won yet you ground stadium place being held played comets tides golconda konkan gol kon runout lbw stumped caught rn rpo sr econ expensive economical`.split(/\s+/));

const NUMBER_WORDS: Record<string, number> = { first: 1, second: 2, third: 3, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const s = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

export function directAnswer(question: string, f: Facts): string | null {
  let q = question.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/no-balls?/g, 'noballs').replace(/run-rate/g, 'run rate').replace(/run-out/g, 'runout');
  q = ` ${q.replace(/d'costa/g, 'dcosta').replace(/'s\b/g, ' ').replace(/'/g, '').replace(/[^a-z0-9. ]+/g, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim()} `;

  // Which players and team are meant? Names are removed before the vocabulary check.
  const named = ALL_PLAYERS.filter(({ player }) => {
    const [first, ...rest] = player.name.toLowerCase().replaceAll("'", '').split(' ');
    return q.includes(` ${rest.join(' ')} `) || q.includes(` ${first} `);
  }).map(({ player }) => player.name);
  for (const { player } of ALL_PLAYERS) for (const part of player.name.toLowerCase().replaceAll("'", '').split(' ')) q = q.replaceAll(` ${part} `, ' ');
  const words = q.trim().split(' ').filter(Boolean);
  if (words.some((w) => !KNOWN.has(w) && !/^\d+(st|nd|rd|th)?$/.test(w))) return null;
  if (named.length > 1) return null;
  const has = (re: RegExp) => re.test(q);
  const digits = words.map((w) => /^(\d+)(st|nd|rd|th)?$/.exec(w)?.[1]).filter(Boolean).map(Number);

  const now = f.now;
  const innings = f.innings;
  const live = innings[innings.length - 1];
  const teamName = has(/ (comets|golconda|gol) /) ? 'Golconda Comets' : has(/ (tides|konkan) /) ? 'Konkan Tides' : null;
  const asked = has(/ (first|1st) innings /) ? innings[0] : has(/ (second|2nd) innings /) ? innings[1] : undefined;
  if (has(/ (second|2nd) innings /) && !asked) return 'The second innings has not started yet.';

  if (named.length === 1) return digits.length ? null : aboutPlayer(named[0], has, f);

  // One particular over, or a run of overs.
  const inn = asked ?? (teamName ? innings.find((i) => i.team === teamName) : undefined) ?? live;
  const overNo = /(?: over (?:number )?(\d+) )|(?: (\d+)(?:st|nd|rd|th) over )/.exec(q);
  if (overNo) {
    const n = Number(overNo[1] ?? overNo[2]);
    const o = inn.overByOver.find((x) => x.over === n);
    return o ? `Over ${n} of the ${inn.team} innings went for ${s(o.runs, 'run')}${o.wickets ? ` with ${s(o.wickets, 'wicket')}` : ''}.` : n >= 1 && n <= 20 ? `Over ${n} of the ${inn.team} innings has not been bowled yet.` : null;
  }
  const lastN = / last (\d+|two|three|four|five|six|ten) overs /.exec(q);
  if (lastN) {
    const n = Number(lastN[1]) || NUMBER_WORDS[lastN[1]];
    const some = inn.overByOver.slice(-n);
    if (some.length < n) return `Only ${s(some.length, 'over')} of the ${inn.team} innings ${some.length === 1 ? 'has' : 'have'} been bowled so far.`;
    return `The last ${n} overs of the ${inn.team} innings brought ${s(some.reduce((a, o) => a + o.runs, 0), 'run')} and ${s(some.reduce((a, o) => a + o.wickets, 0), 'wicket')}.`;
  }
  if (digits.length) return null; // a number we have no use for means the question asks something finer

  if (has(/ last over | previous over /)) {
    const done = inn === live && !Number.isInteger(Number(live.overs)) ? inn.overByOver.slice(0, -1) : inn.overByOver;
    const o = done[done.length - 1];
    return o ? `The last completed over, over ${o.over}, went for ${s(o.runs, 'run')}${o.wickets ? ` with ${s(o.wickets, 'wicket')}` : ''}.` : 'No over has been completed in this innings yet.';
  }
  if (has(/ (current|this) over /)) {
    const o = live.overByOver[live.overByOver.length - 1];
    return o ? `Over ${o.over} has gone for ${s(o.runs, 'run')} so far${o.wickets ? ` with ${s(o.wickets, 'wicket')}` : ''}.` : 'The first over has not started yet.';
  }
  if (has(/ (best|biggest|most|highest) .*over /) && !has(/ overs /)) {
    const o = [...inn.overByOver].sort((a, b) => b.runs - a.runs)[0];
    return o ? `The biggest over of the ${inn.team} innings is over ${o.over}, which went for ${s(o.runs, 'run')}.` : null;
  }
  if (has(/ last ball | previous ball /)) {
    const b = f.lastBalls[f.lastBalls.length - 1];
    return b ? `Last ball, ${b.over}: ${b.bowler} to ${b.batter}, ${b.dismissed ? `wicket, ${b.dismissed} ${b.how}` : b.result.toLowerCase()}.` : 'No ball has been bowled yet.';
  }

  // Results
  if (has(/ (previous|last) (match|game) /) || (has(/ who won | winner /) && !f.match.finished)) {
    const p = f.previousResult;
    const wasLast = p ? `The last match, game ${p.game}: ${p.text}. ${teamOf(p.first.team)} made ${p.first.score}, ${teamOf(p.second.team)} made ${p.second.score}.` : 'There is no earlier result yet.';
    return has(/ (previous|last) /) ? wasLast : `This match is still being played. ${wasLast}`;
  }
  if (f.match.finished && has(/ (won|winner|result|win|winning) /)) return `${f.match.result}.`;
  if (has(/ (win|winning|jeet|jeetega|chance|chances|favourite|leading|lead) /) && !has(/ leader| predict/)) {
    const [[a, pa], [b, pb]] = Object.entries(now.winChancePercent);
    const chase = now.need !== null ? ` ${now.batting} need ${s(now.need, 'run')} from ${s(now.ballsLeft, 'ball')}.` : '';
    return pa === pb ? `It is level: both sides are at ${pa}%.${chase}` : `${pa > pb ? a : b} are ahead right now. We put their chance of winning at ${Math.max(pa, pb)}%.${chase}`;
  }
  if (has(/ (leaderboard|predictor|predictions?|leaders?) /)) {
    const l = f.predictionLeaders.filter((x) => x.points > 0);
    return l.length ? `Top of the prediction leaderboard: ${and(l.slice(0, 3).map((x) => `${x.name} with ${s(x.points, 'point')}`))}.` : 'Nobody has scored prediction points yet.';
  }

  // The chase
  if (has(/ target /)) return now.target !== null ? `${now.batting} are chasing ${now.target}. They need ${s(now.need!, 'more run')} from ${s(now.ballsLeft, 'ball')}.`.replace(/more runs? /, 'more ') : 'No target yet: the first innings is still being played.';
  if (has(/ (rrr|required|requires?|need|needs|needed|chahiye) /)) {
    return now.need !== null ? `${now.batting} need ${s(now.need, 'run')} from ${s(now.ballsLeft, 'ball')}, a required rate of ${now.requiredRate}.` : 'This is the first innings, so there is nothing to chase yet.';
  }
  if (has(/ (run rate|runrate|rr|rpo|rate) /) && !has(/ strike rate /)) return `${inn.team} ${inn === live ? 'are scoring' : 'scored'} at ${inn.runRate} runs an over.`;
  if (has(/ (left|remain|remaining) /) && has(/ (balls?|overs?) /)) return `${s(now.ballsLeft, 'ball')} left in this innings. ${now.overs} overs have been bowled.`;

  // People
  if (has(/ partner| together | stand /)) {
    if (has(/ (best|biggest|highest|top) /)) {
      const p = [...inn.partnerships].sort((a, b) => b.runs - a.runs)[0];
      return `The best partnership of the ${inn.team} innings is ${p.runs} off ${s(p.balls, 'ball')} between ${p.a} and ${p.b}.`;
    }
    return `${now.onStrike} and ${now.otherEnd} have put on ${s(now.partnership.runs, 'run')} off ${s(now.partnership.balls, 'ball')} so far.`;
  }
  if (has(/ (last|latest|recent|previous) (wicket|batter|batsman|man) | (last|just) (got )?out | who (got|is|was) out /)) {
    const w = inn.fallOfWickets[inn.fallOfWickets.length - 1];
    if (!w) return `No wicket has fallen in the ${inn.team} innings yet.`;
    const b = inn.batting.find((x) => x.name === w.batter)!;
    return `The last wicket was ${w.batter}, ${b.status}, for ${b.runs} off ${s(b.balls, 'ball')}. That left ${inn.team} on ${w.runs}/${w.wicket} after ${w.over} overs.`;
  }
  const allBat = (teamName || asked ? [inn] : innings).flatMap((i) => i.batting);
  const allBowl = (teamName && !asked ? innings.filter((i) => i.team !== teamName) : asked ? [asked] : innings).flatMap((i) => i.bowling);
  if (has(/ most (sixes|fours) | (sixes|fours) .*most /)) {
    const key = has(/ sixes /) ? 'sixes' as const : 'fours' as const;
    const b = [...allBat].sort((x, y) => y[key] - x[key])[0];
    return b?.[key] ? `${b.name} has hit the most ${key}: ${b[key]}.` : `Nobody has hit a ${key === 'sixes' ? 'six' : 'four'} yet.`;
  }
  if (has(/ (expensive|economical) /) && !named.length) {
    const dear = has(/ expensive /);
    const b = [...allBowl].filter((x) => Number(x.overs) >= 1).sort((x, y) => (dear ? y.economy - x.economy : x.economy - y.economy))[0];
    return b ? `${b.name} has been the ${dear ? 'most expensive' : 'most economical'}: ${b.wickets}/${b.runs} in ${b.overs} overs, ${b.economy} an over.` : 'Nobody has bowled a full over yet.';
  }
  if (has(/ (best|top|leading|most|highest|sabse) .*(bowler|bowling|wickets?|figures|economy) /)) {
    const b = [...allBowl].sort((x, y) => y.wickets - x.wickets || x.runs - y.runs)[0];
    return b ? `${b.name} has the best figures: ${b.wickets}/${b.runs} in ${b.overs} overs.` : 'Nobody has bowled yet.';
  }
  if (has(/ (best|top|highest|most|leading|sabse) .*(scorers?|score|runs?|batter|batsman|batting) | highest /)) {
    const b = [...allBat].sort((x, y) => y.runs - x.runs || x.balls - y.balls)[0];
    return `${b.name} is the top scorer with ${b.runs}${b.status === 'not out' ? ' not out' : ''} off ${s(b.balls, 'ball')}.`;
  }
  if (has(/ yet to bat | still to bat | left to bat /)) return live.yetToBat.length ? `Still to bat for ${live.team}: ${and(live.yetToBat)}.` : `Everybody in the ${live.team} side has been in to bat.`;
  if (has(/ (who|kaun|kon|whos) /) && has(/ (bowling|bowler|bowl) /) && !teamName) {
    const b = live.bowling.find((x) => x.name === now.bowler);
    return `${now.bowler} has the ball${b ? `, with figures of ${b.wickets}/${b.runs} in ${b.overs} overs` : ''}.`;
  }
  if (has(/ (batting|bat|batters|batsmen|crease|strike|striker) /) && !has(/ strike rate /)) {
    if (has(/ (which|what) (team|side) /)) return `${now.batting} are batting, on ${now.score} after ${now.overs} overs.`;
    const line = (n: string) => { const b = live.batting.find((x) => x.name === n)!; return `${n} (${b.runs} off ${b.balls})`; };
    return `${line(now.onStrike)} is on strike and ${line(now.otherEnd)} is at the other end, for ${now.batting}.`;
  }

  // Counts
  if (has(/ (extras?|wides?|noballs?|byes?) /)) {
    const e = inn.extras;
    return `${inn.team} have been given ${s(e.total, 'extra')}: ${s(e.wides, 'run')} in wides, ${e.noballs} in no-balls, ${e.byes} in byes and ${e.legbyes} in leg byes.`;
  }
  if (has(/ (sixes|sixers?|fours|boundaries|boundary) /)) {
    const part = (i: typeof inn) => `${i.team} have hit ${s(i.fours, 'four')} and ${s(i.sixes, 'six')}`.replace(/sixs/, 'sixes');
    return `${(teamName || asked ? [inn] : innings).map(part).join('. ')}.`;
  }
  if (has(/ (venue|ground|stadium) /) || has(/ where .*(match|game|played|playing|held) /)) return `The match is at ${f.match.venue}.`;
  if (has(/ (which|what|kaunsa) teams? | who is playing | whos playing /)) return `${f.match.teams[0]} against ${f.match.teams[1]}, a T20 at ${f.match.venue}.`;
  if (has(/ wickets? | out /) && has(/ (how many|kitne|fallen|lost|down) /)) return `${inn.team} have lost ${s(inn.wickets, 'wicket')} and are ${inn.score}.`;

  if (has(/ (score|scores|scored|runs?|total|status|summary|state|scorecard|doing|overs?) /) || has(/ (match|game) (now|status) /)) {
    if (teamName && !innings.some((i) => i.team === teamName)) return `${teamName} have not batted yet. ${now.batting} are ${now.score} after ${now.overs} overs.`;
    if (inn !== live) return `${inn.team} made ${inn.score} in ${inn.overs} overs.`;
    const chase = f.match.finished ? ` ${f.match.result}.` : now.need !== null ? ` They need ${now.need} more from ${s(now.ballsLeft, 'ball')} to win.` : '';
    return `${inn.team} are ${inn.score} after ${inn.overs} overs, scoring at ${inn.runRate} an over.${chase}`;
  }
  return null;
}

const teamOf = (id: string) => (id === 'GOL' ? 'Golconda Comets' : 'Konkan Tides');

function aboutPlayer(name: string, has: (re: RegExp) => boolean, f: Facts): string | null {
  const side = ALL_PLAYERS.find((p) => p.player.name === name)!;
  const bat = f.innings.flatMap((i) => i.batting).find((b) => b.name === name);
  const bowl = f.innings.flatMap((i) => i.bowling).find((b) => b.name === name);
  const isBowler = !!side.player.bowl;
  const noBat = `${name} has not batted in this match yet.`;
  const noBowl = isBowler ? `${name} has not bowled in this match yet.` : `${name} does not bowl for the ${teamOf(side.team)}.`;

  if (has(/ (last over|this over|current over|last ball|partner\w*|innings) /)) return null;
  if (has(/ (wickets?|economy|econ|conceded|concede|figures|spell|bowled|bowling|gave|overs) /) && !has(/ (who|out) /)) {
    if (!bowl) return noBowl;
    if (has(/ (economy|econ) /)) return `${name} is going at ${bowl.economy} runs an over: ${bowl.wickets}/${bowl.runs} in ${bowl.overs} overs.`;
    return `${name} has ${bowl.wickets}/${bowl.runs} in ${bowl.overs} overs, an economy of ${bowl.economy}.`;
  }
  if (has(/ (out|dismissed|who|caught|lbw|stumped|runout) /)) {
    if (!bat) return noBat;
    return bat.status === 'not out' ? `${name} is not out, on ${bat.runs} off ${s(bat.balls, 'ball')}.` : `${name} is out: ${bat.status}, for ${bat.runs} off ${s(bat.balls, 'ball')}.`;
  }
  if (has(/ (sixes|sixers?|six|fours?|boundaries|boundary) /)) return bat ? `${name} has hit ${s(bat.fours, 'four')} and ${bat.sixes} ${bat.sixes === 1 ? 'six' : 'sixes'}.` : noBat;
  if (has(/ (strike rate|sr) /)) return bat ? `${name} is striking at ${bat.strikeRate}: ${bat.runs} off ${s(bat.balls, 'ball')}.` : noBat;
  if (has(/ (won|win|predictions?|points|leaderboard|catch|best|most|top) /)) return null;
  const parts: string[] = [];
  if (bat) parts.push(`${name} has made ${s(bat.runs, 'run')} off ${s(bat.balls, 'ball')} with ${s(bat.fours, 'four')} and ${bat.sixes} ${bat.sixes === 1 ? 'six' : 'sixes'}, ${bat.status === 'not out' ? 'and is not out' : bat.status.startsWith('run out') ? bat.status : `out ${bat.status}`}.`);
  if (bowl) parts.push(`${bat ? 'With the ball' : `${name} has bowled`}: ${bowl.wickets}/${bowl.runs} in ${bowl.overs} overs.`);
  return parts.length ? parts.join(' ') : isBowler ? `${name} has not batted or bowled in this match yet.` : noBat;
}
