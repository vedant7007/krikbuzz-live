'use client';
import { memo, useMemo, useState } from 'react';
import { buildCard, groupOvers, outcome, plural, surname, TEAMS, type OverGroup } from '@/lib/derive';
import { showAgain } from '@/lib/replay';
import { useLive } from '@/lib/store';
import type { Delivery, InningsSummary } from '@/lib/types';
import { Token } from './bits';
import { Icon } from './Icon';

const Ball = memo(function Ball({ d, fresh, out }: { d: Delivery; fresh: boolean; out?: string }) {
  const { label, kind } = outcome(d);
  const big = kind === 'four' || kind === 'six';
  const detail = `${surname(d.bowler)} to ${surname(d.striker)}, ${Math.round(d.speedKph)} kph${d.shot && !d.wicket ? `, ${d.shot}` : ''}`;
  return (
    <li className={`ball${big || d.wicket ? ` big ${kind}` : ''}${d.wicket ? ' wkt on-dark' : ''}${fresh ? ' enter' : ''}`}>
      <span className="no fig">{d.over}.{d.ball}</span>
      <Token label={label} kind={kind} />
      <div>
        {(big || d.wicket) && <span className="shout">{d.wicket ? 'Out!' : big && kind === 'six' ? 'Six!' : 'Four!'}</span>}
        {d.commentary ? <p className="txt">{d.commentary}</p> : <span className="writing" role="img" aria-label="Commentary on its way"><i /><i /><i /></span>}
        {out && <p className="out">{out}</p>}
        {(big || d.wicket) && <p className="sub">{detail}</p>}
      </div>
      <button className="again" onClick={() => showAgain(d)} aria-label={`Replay ball ${d.over}.${d.ball}`} title={`${detail}. See it again.`}><Icon name="replay" /></button>
    </li>
  );
});

export const Summary = ({ s, title }: { s: InningsSummary; title: string }) => (
  <div className="summary">
    <h3>{title}</h3>
    <ol>{s.highlights.map((h, i) => <li key={i}>{h}</li>)}</ol>
    <p>{s.source === 'ai' ? 'Written by AI from this innings\' ball data, then checked against it.' : 'Written from this innings\' ball data.'}</p>
  </div>
);

export function Commentary() {
  const deliveries = useLive(l => l.state?.deliveries);
  const summaries = useLive(l => l.state?.summaries);
  const game = useLive(l => l.state?.game);
  const [shown, setShown] = useState(3);
  const [only, setOnly] = useState<'all' | 'big'>('all');

  const { groups, outs } = useMemo(() => {
    const ds = deliveries ?? [];
    const lines = new Map<string, string>();
    for (const inn of [1, 2] as const) {
      const card = buildCard(ds, inn);
      card?.batting.forEach(b => { if (b.out) lines.set(`${inn}${b.name}`, `${b.name} ${b.out}, ${b.runs} from ${b.balls}`); });
    }
    return { groups: groupOvers(ds).reverse(), outs: lines };
  }, [deliveries]);

  const newest = deliveries?.[deliveries.length - 1]?.seq;
  const wanted = (b: Delivery) => only === 'all' || b.wicket || b.runs >= 4;
  const list: OverGroup[] = only === 'all' ? groups.slice(0, shown) : groups.filter(g => g.balls.some(wanted));

  return (
    <section id="commentary" aria-labelledby="commentary-h">
      <div className="sec-head">
        <h2 id="commentary-h">Ball by ball</h2>
        <div className="seg" role="group" aria-label="Filter commentary">
          <button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>Every ball</button>
          <button aria-pressed={only === 'big'} onClick={() => setOnly('big')}>Fours, sixes and wickets</button>
        </div>
      </div>
      {!deliveries && Array.from({ length: 5 }, (_, i) => <div key={i} className="skel" style={{ height: 62, marginTop: 10 }} />)}
      {deliveries && !list.length && <p className="muted">{only === 'big' ? 'No boundaries or wickets yet in this match.' : 'The first ball is on its way.'}</p>}
      {list.map((g, i) => {
        const bat = g.balls[0].battingTeam;
        const ended = i > 0 && list[i - 1].innings !== g.innings ? summaries?.find(s => s.game === game && s.innings === g.innings) : null;
        return (
          <div key={`${g.innings}-${g.over}`} className={`og${i === 2 && shown === 3 && only === 'all' ? ' third' : ''}`}>
            {ended && <Summary s={ended} title={`How the ${TEAMS[bat].short} innings went`} />}
            <div className="over-head">
              <b>Over {g.over + 1}</b>
              <span className="muted">{g.runs === 0 && g.complete ? 'Maiden' : plural(g.runs, 'run')}{g.wickets ? `, ${plural(g.wickets, 'wicket')}` : ''}</span>
              <span className="sum fig">{TEAMS[bat].short} {g.totalRuns}/{g.totalWickets}</span>
            </div>
            <ol>
              {[...g.balls].reverse().filter(wanted).map(d => <Ball key={d.seq} d={d} fresh={d.seq === newest} out={d.wicket ? outs.get(`${d.innings}${d.dismissed}`) : undefined} />)}
            </ol>
          </div>
        );
      })}
      {only === 'all' && groups.length > shown && <button className="btn line wide" style={{ marginTop: 20 }} onClick={() => setShown(n => n + 6)}>Show earlier overs</button>}
    </section>
  );
}
