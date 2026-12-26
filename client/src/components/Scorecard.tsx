'use client';
import { useMemo, useState } from 'react';
import { buildCard, plural, surname, TEAMS } from '@/lib/derive';
import { useLive } from '@/lib/store';
import type { InningsCard } from '@/lib/types';
import { Summary } from './Commentary';
import { Crest } from './Icon';

export function Scorecard() {
  const state = useLive(l => l.state);
  const [picked, setPicked] = useState<1 | 2 | null>(null);
  const cards = useMemo(() => {
    if (!state) return [];
    return ([1, 2] as const).map(i => {
      const server = state.innings.find(c => c.innings === i);
      const squad = server && server.team === state.deliveries.find(d => d.innings === i)?.battingTeam ? [...server.batting.map(b => b.name), ...server.yetToBat] : [];
      return buildCard(state.deliveries, i, squad);
    });
  }, [state]);
  if (!state) return <div style={{ marginTop: 32 }} aria-busy="true"><div className="skel" style={{ height: 96 }} /><div className="skel" style={{ height: 420, marginTop: 24 }} /></div>;

  const show = picked && cards[picked - 1] ? picked : state.score.innings;
  const card = cards[show - 1];
  const summary = state.summaries.find(s => s.game === state.game && s.innings === show);
  const batFirst = cards[0]?.team ?? state.score.battingTeam;
  return (
    <>
      <div className="inn-tabs" role="tablist" aria-label="Innings">
        {([1, 2] as const).map(i => {
          const c = cards[i - 1];
          const team = c?.team ?? (batFirst === 'GOL' ? 'KON' : 'GOL');
          return (
            <button key={i} role="tab" aria-selected={show === i} disabled={!c} className={team} onClick={() => setPicked(i)}>
              <Crest team={team} size={44} />
              <span><b>{TEAMS[team].name}</b><small>{c ? `${c.overs} overs` : 'Yet to bat'}</small></span>
              {c && <span className="s fig">{c.runs}/{c.wickets}</span>}
            </button>
          );
        })}
      </div>
      {card && <div className={`card-grid ${card.team}`}><div className="stack"><Batting c={card} /><Bowling c={card} /></div><div className="stack">{summary && <Summary s={summary} title="Three things from this innings" />}<Stands c={card} /><Falls c={card} /></div></div>}
    </>
  );
}

const Batting = ({ c }: { c: InningsCard }) => (
  <section><h2>Batting</h2><div className="scroll"><table className="tbl">
    <thead><tr><th scope="col">Batter</th><th scope="col">Runs</th><th scope="col">Balls</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">Strike rate</th></tr></thead>
    <tbody>{c.batting.map(b => (
      <tr key={b.name} className={b.batting ? 'in' : ''}><td><span className="nm">{b.name}</span><span className="how">{b.out ?? (b.batting ? 'batting' : 'not out')}</span></td><td className="k">{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls ? b.strikeRate.toFixed(1) : '0.0'}</td></tr>))}</tbody>
    <tfoot><tr><td>Extras</td><td className="k">{c.extras.total}</td><td colSpan={4} className="muted">{[[c.extras.wides, 'wd'], [c.extras.noballs, 'nb'], [c.extras.byes, 'b'], [c.extras.legbyes, 'lb']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ')}</td></tr>
      <tr><td>Total</td><td className="k">{c.runs}/{c.wickets}</td><td colSpan={4} className="muted">{c.overs} overs, {c.runRate.toFixed(2)} an over</td></tr></tfoot>
  </table></div>
    {c.yetToBat.length > 0 && <p className="muted" style={{ marginTop: 14 }}>Yet to bat: {c.yetToBat.join(', ')}</p>}
  </section>
);

const Bowling = ({ c }: { c: InningsCard }) => (
  <section><h2>Bowling</h2><div className="scroll"><table className="tbl bowling">
    <thead><tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Maidens</th><th scope="col">Runs</th><th scope="col">Wickets</th><th scope="col">Economy</th></tr></thead>
    <tbody>{c.bowling.map(b => <tr key={b.name} className={b.bowling ? 'in' : ''}><td><span className="nm">{b.name}</span></td><td>{b.overs}</td><td>{b.maidens}</td><td>{b.runs}</td><td className="k">{b.wickets}</td><td>{b.economy.toFixed(2)}</td></tr>)}</tbody>
  </table></div></section>
);

function Stands({ c }: { c: InningsCard }) {
  const max = Math.max(1, ...c.partnerships.map(p => p.runs));
  return <section><h2>Partnerships</h2><ol style={{ marginTop: 6 }}>{c.partnerships.map((p, i) => (
    <li className="stand" key={i}><div className="names"><span>{surname(p.a)} and {surname(p.b)}{p.unbroken && <span className="muted">, together now</span>}</span><span className="tnum"><b>{p.runs}</b> <span className="muted">({p.balls})</span></span></div><div className="meter"><span style={{ width: `${(p.runs / max) * 100}%` }} /></div></li>))}</ol></section>;
}

const Falls = ({ c }: { c: InningsCard }) => (
  <section><h2>Fall of wickets</h2>{c.fallOfWickets.length ? (
    <table className="tbl"><thead><tr><th scope="col">Batter</th><th scope="col">Score</th><th scope="col">Over</th></tr></thead>
      <tbody>{c.fallOfWickets.map(f => <tr key={f.wicket}><td>{f.batter}</td><td className="k">{f.runs}/{f.wicket}</td><td>{f.over}</td></tr>)}</tbody></table>
  ) : <p className="muted" style={{ marginTop: 10 }}>{plural(0, 'wicket').replace('0', 'No')} down.</p>}</section>
);
