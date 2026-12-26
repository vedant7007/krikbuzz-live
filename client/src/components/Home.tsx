'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { bucketOf, buildCard, groupOvers, otherTeam, outcome, plural, surname, TEAMS, type Kind, type OverGroup } from '@/lib/derive';
import { useLive } from '@/lib/store';
import type { Bucket, GameResult, Score } from '@/lib/types';
import { Roll, Token } from './bits';
import { Crest } from './Icon';

/** The score said the way you would say it to somebody who does not follow cricket. */
function inWords(s: Score): string {
  const us = TEAMS[s.battingTeam].short, them = TEAMS[otherTeam(s.battingTeam)].short;
  if (s.need !== null && s.need <= 0) return `The ${us} have done it. The next match is about to begin.`;
  if (s.wickets >= 10 || s.legalBalls >= 120) return s.innings === 1 ? `The ${us} are finished on ${s.runs}. The ${them} bat next and must beat that.` : `It is over, and the ${us} fell short. The next match is about to begin.`;
  if (s.need !== null) return `The ${us} need ${plural(s.need, 'more run')} from ${plural(s.ballsLeft, 'ball')} to win.`;
  if (!s.legalBalls) return `The ${us} are just walking out to bat.`;
  return `The ${us} have made ${plural(s.runs, 'run')}. ${s.wickets ? `${s.wickets} of their 10 batters ${s.wickets === 1 ? 'is' : 'are'} out` : 'Nobody is out yet'}, and they have ${plural(s.ballsLeft, 'ball')} left.`;
}

/** The black tin board on the front page. The numbers on it are the real ones, and they change while you read. */
export function TinBoard() {
  const s = useLive(l => l.state?.score);
  const game = useLive(l => l.state?.game);
  if (!s) return <div className="tin" aria-busy="true"><p className="tin-top">Finding the score</p><div style={{ height: 290 }} /></div>;
  const [a, b] = [s.striker, s.nonStriker].sort((x, y) => (x.name < y.name ? -1 : 1));
  return (
    <div>
      <Link href="/match" className="tin" aria-label={`Live score. ${inWords(s)} Open the match.`}>
        <span className="tin-top"><span>Match {game}, on now</span><span>{TEAMS[s.battingTeam].name} batting</span></span>
        <span className="tin-total plates fig">
          <span><small>Runs</small><Roll value={s.runs} /></span>
          <span><small>Out</small><Roll value={s.wickets} /></span>
          <span><small>Overs</small><Roll value={s.overs} /></span>
        </span>
        <span className="tin-rows">
          {[a, b].map(p => <span key={p.name}><span>{surname(p.name)}</span><b className="fig">{p.runs}</b></span>)}
          <span><span>{s.target ? 'To win' : 'Runs an over'}</span><b className="fig">{s.target ? Math.max(0, s.need ?? 0) : s.runRate.toFixed(1)}</b></span>
          <span className="tin-over"><span>This over</span><span>{s.thisOver.slice(-7).map((x, i) => <Token key={i} small label={x.label} kind={x.kind} />)}</span></span>
        </span>
      </Link>
      <p className="tin-says"><b>In plain words:</b> {inWords(s)}</p>
    </div>
  );
}

const BOXES: Bucket[] = ['0-5', '6-10', '11+'];
const ORDER = { '0-5': 0, '6-10': 1, '11+': 2 };

interface Round { id: string; ask: string; runs: number; balls: { label: string; kind: Kind; total: number }[] }
/** Shown in the first minute of a match, before it has a finished over of its own. */
const EXAMPLE: Round = {
  id: 'example', ask: 'Here is a practice over. The field is up and the batter is in the mood. How many runs will come from these six balls?', runs: 9,
  balls: ([['1', 'run', 1], ['0', 'dot', 0], ['4', 'four', 4], ['1', 'run', 1], ['2', 'run', 2], ['1', 'run', 1]] as const).map(([label, kind, total]) => ({ label, kind, total })),
};
const toRound = (o: OverGroup): Round => ({
  id: `${o.innings}-${o.over}`, runs: o.runs, balls: o.balls.map(d => ({ ...outcome(d), total: d.totalRuns })),
  ask: `Over ${o.over + 1} of this match. ${surname(o.balls[0].bowler)} has the ball, ${surname(o.balls[0].striker)} is batting. How many runs will come from these six balls?`,
});

/** A practice round on an over that has already been bowled, so the game explains itself without an account. */
export function Practice() {
  const deliveries = useLive(l => l.state?.deliveries);
  const rounds = useMemo(() => { const r = groupOvers(deliveries ?? []).filter(o => o.complete).map(toRound); return r.length ? r : [EXAMPLE]; }, [deliveries]);
  const [round, setRound] = useState<Round | null>(null);
  const [said, setSaid] = useState<Bucket | null>(null);
  const [seen, setSeen] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);
  const now = round ?? rounds[rounds.length - 1];
  const say = (b: Bucket) => {
    if (said) return;
    setRound(now); setSaid(b); setSeen(0); // hold on to this over even if the match moves on
    let n = 0;
    timer.current = setInterval(() => { setSeen(++n); if (n >= now.balls.length) clearInterval(timer.current); }, 420);
  };
  const again = () => {
    const others = rounds.filter(r => r.id !== now.id);
    setRound(others[Math.floor(Math.random() * others.length)] ?? now); setSaid(null); setSeen(0);
  };
  const finished = !!said && seen >= now.balls.length;
  const points = said ? [10, 3, 0][Math.abs(ORDER[said] - ORDER[bucketOf(now.runs)])] : 0;
  const count = now.balls.slice(0, seen).reduce((n, b) => n + b.total, 0);
  return (
    <div className="practice">
      <p className="ask">{now.ask}</p>
      <div className="buckets">
        {BOXES.map(b => <button key={b} className="bucket" aria-pressed={said === b} disabled={!!said && said !== b} onClick={() => say(b)}><span className="r fig">{b.replace('-', ' to ')}</span><span className="l">{b === '0-5' ? 'Not many' : b === '6-10' ? 'About normal' : 'A lot'}</span></button>)}
      </div>
      <div className="reveal" aria-live="polite">
        {!said && <p>Pick one. It is only practice.</p>}
        {said && <div className="over-row">{now.balls.slice(0, seen).map((b, i) => <Token key={i} label={b.label} kind={b.kind} fresh={i === seen - 1} />)}<span className="fig sum">{count}</span></div>}
        {finished && <p><b>{plural(now.runs, 'run')}. {points === 10 ? 'You got it, 10 points.' : points === 3 ? 'One box off, so 3 points.' : 'Not this time.'}</b> {rounds.length > 1 && <button className="textbtn" onClick={again}>Try another</button>}</p>}
      </div>
    </div>
  );
}

/** A question answered from this match while you read, worked out from the same balls as the scorecard. */
export function AskSample() {
  const deliveries = useLive(l => l.state?.deliveries);
  const s = useLive(l => l.state?.score);
  const top = useMemo(() => (s && deliveries ? buildCard(deliveries, s.innings)?.batting.toSorted((a, b) => b.runs - a.runs)[0] : null), [deliveries, s]);
  return (
    <div className="sample">
      <p className="q">Who is the top scorer?</p>
      <p className="a">{top ? `${top.name} has the most runs in this innings: ${top.runs} from ${plural(top.balls, 'ball')}.` : 'The innings is about to start, so nobody has scored yet.'}</p>
      <p className="q">Will Kohli play today?</p>
      <p className="a">I can only answer from this match, and that is not in it.</p>
    </div>
  );
}

/** The last three matches, in a line each. */
export function Lately() {
  const [games, setGames] = useState<GameResult[] | null>(null);
  const latest = useLive(l => l.state?.lastResult?.game);
  useEffect(() => { api.games().then(r => setGames(r.games.slice(0, 3))).catch(() => setGames([])); }, [latest]);
  if (games && !games.length) return <p className="lede">The first match is still being played.</p>;
  return (
    <ul className="lately">
      {(games ?? [null, null, null]).map((g, i) => g
        ? <li key={g.game}>{g.winner && <Crest team={g.winner} size={34} />}<span><b>{g.text}</b><span className="muted">Match {g.game}{g.topScorer ? `. Best with the bat: ${g.topScorer}` : ''}</span></span></li>
        : <li key={i}><span className="skel" style={{ height: 44 }} /></li>)}
    </ul>
  );
}
