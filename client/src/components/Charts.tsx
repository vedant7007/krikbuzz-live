'use client';
import { useMemo, useState } from 'react';
import { groupOvers, outcome, plural, TEAMS, type OverGroup } from '@/lib/derive';
import { showAgain } from '@/lib/replay';
import { useLive } from '@/lib/store';
import type { Delivery, TeamId } from '@/lib/types';

/* Kit colours, with marigold deepened so thin lines read on white. */
const INK: Record<TeamId, string> = { GOL: '#d97f00', KON: '#2340e8' };
const KIND = { four: '#ffd21f', six: '#6d33d9', wicket: '#c8102e', run: '#7f8f9a', dot: '#b4c0c9', extra: '#c99a2e' } as const;

export function Analysis() {
  const deliveries = useLive(l => l.state?.deliveries);
  const ds = useMemo(() => deliveries ?? [], [deliveries]);
  const overs = useMemo(() => groupOvers(ds), [ds]);
  return (
    <section className="analysis" id="charts" aria-labelledby="charts-h">
      <div className="wrap">
        <h2 id="charts-h">The innings, drawn</h2>
        <p className="lede" style={{ marginTop: 8 }}>Every line and dot below is one ball. Click any of them to see it again on the ground.</p>
        <div className="charts">
          <Worm overs={overs} />
          <WagonWheel ds={ds} />
          <Manhattan overs={overs} />
          <PitchMap ds={ds} />
        </div>
      </div>
    </section>
  );
}

const byInnings = (overs: OverGroup[]) => ([1, 2] as const).map(i => overs.filter(o => o.innings === i)).filter(x => x.length);
const teamOf = (o: OverGroup) => o.balls[0].battingTeam;
const Legend = ({ sets }: { sets: OverGroup[][] }) => (
  <div className="legend">{sets.map(s => <span key={s[0].innings}><i style={{ '--c': INK[teamOf(s[0])] } as React.CSSProperties} />{TEAMS[teamOf(s[0])].short}</span>)}</div>
);

/** Running total after each over, both innings on one scale. */
function Worm({ overs }: { overs: OverGroup[] }) {
  const [at, setAt] = useState<number | null>(null);
  const sets = byInnings(overs);
  const W = 720, H = 392, L = 46, R = 14, T = 12, B = 28;
  const top = Math.max(60, ...overs.map(o => o.totalRuns));
  const step = top > 160 ? 50 : top > 80 ? 40 : 20;
  const max = Math.ceil(top / step) * step;
  const x = (over: number) => L + (over / 20) * (W - L - R);
  const y = (runs: number) => T + (1 - runs / max) * (H - T - B);
  const reach = (o: OverGroup) => o.over + Math.min(1, o.balls.filter(b => b.legal).length / 6);
  const read = at === null ? [] : sets.map(s => s.find(o => o.over === at)).filter((o): o is OverGroup => !!o);
  return (
    <figure className="panel">
      <header>
        <div><h3>Who is ahead</h3><p className="cap">{read.length ? read.map(o => `${TEAMS[teamOf(o)].short} ${o.totalRuns}/${o.totalWickets}`).join(', ') + ` after ${at! + 1} overs` : 'Runs added up, over by over. A red dot is a wicket.'}</p></div>
        <Legend sets={sets} />
      </header>
      <svg className="chart big" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={sets.map(s => `${TEAMS[teamOf(s[0])].name} ${s[s.length - 1].totalRuns} for ${s[s.length - 1].totalWickets}`).join('. ') || 'No overs bowled yet'}
        onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); const o = Math.floor((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / 20)); setAt(o >= 0 && o < 20 ? o : null); }} onPointerLeave={() => setAt(null)}>
        {Array.from({ length: max / step + 1 }, (_, i) => i * step).map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#c3ced6" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
        {[5, 10, 15, 20].map(o => <text key={o} x={x(o)} y={H - 6} textAnchor="middle">{o === 20 ? '20 overs' : o}</text>).map((t, i) => (i === 3 ? <text key="20" x={W - R} y={H - 6} textAnchor="end">20 overs</text> : t))}
        {at !== null && <rect x={x(at)} width={(W - L - R) / 20} y={T} height={H - T - B} fill="#17120e" opacity=".07" />}
        {sets.map(s => {
          const c = INK[teamOf(s[0])];
          const pts = [[x(0), y(0)], ...s.map(o => [x(reach(o)), y(o.totalRuns)])];
          const end = pts[pts.length - 1];
          return (
            <g key={s[0].innings}>
              <path d={`M${pts.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L')}`} fill="none" stroke={c} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
              {s.filter(o => o.wickets).map(o => Array.from({ length: o.wickets }, (_, i) => <circle key={`${o.over}-${i}`} cx={x(reach(o))} cy={y(o.totalRuns) - i * 11} r="5" fill="#c8102e" stroke="#fff" strokeWidth="1.5" />))}
              <circle cx={end[0]} cy={end[1]} r="4" fill={c} />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Runs in each over, side by side. */
function Manhattan({ overs }: { overs: OverGroup[] }) {
  const sets = byInnings(overs);
  const W = 720, H = 392, L = 8, B = 26, T = 18;
  const max = Math.max(12, ...overs.map(o => o.runs));
  const slot = (W - L) / 20;
  const h = (r: number) => (r / max) * (H - T - B);
  const best = overs.reduce<OverGroup | null>((a, o) => (!a || o.runs > a.runs ? o : a), null);
  return (
    <figure className="panel">
      <header><div><h3>Over by over</h3><p className="cap">{best ? `Biggest over so far: ${best.runs} off over ${best.over + 1} by the ${TEAMS[teamOf(best)].short}` : 'Runs in each over'}</p></div><Legend sets={sets} /></header>
      <svg className="chart big" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Runs scored in each over">
        <line x1={L} x2={W} y1={H - B} y2={H - B} stroke="#17120e" strokeWidth="1.5" />
        {[5, 10, 15, 20].map(o => <text key={o} x={L + (o - 0.5) * slot} y={H - 7} textAnchor="middle">{o}</text>)}
        {sets.map((s, si) => s.map(o => {
          const w = sets.length > 1 ? slot * 0.38 : slot * 0.66;
          const px = L + o.over * slot + slot * 0.1 + (sets.length > 1 ? si * (w + 2) : slot * 0.07);
          return (
            <g key={`${si}-${o.over}`}>
              <title>{`${TEAMS[teamOf(o)].short}, over ${o.over + 1}: ${plural(o.runs, 'run')}${o.wickets ? `, ${plural(o.wickets, 'wicket')}` : ''}`}</title>
              <rect x={px} width={w} y={H - B - Math.max(2, h(o.runs))} height={Math.max(2, h(o.runs))} fill={INK[teamOf(o)]} style={{ transition: 'y .4s, height .4s' }} />
              {Array.from({ length: o.wickets }, (_, i) => <circle key={i} cx={px + w / 2} cy={H - B - h(o.runs) - 8 - i * 10} r="4" fill="#c8102e" />)}
              {sets.length === 1 && !o.wickets && <text className="hide-s" x={px + w / 2} y={H - B - h(o.runs) - 5} textAnchor="middle">{o.runs}</text>}
            </g>
          );
        }))}
      </svg>
    </figure>
  );
}

/** Every scoring shot from above. Bowler at the top, batter at the bottom of the pitch, as on television. */
export function WagonWheel({ ds }: { ds: Delivery[] }) {
  const [who, setWho] = useState('');
  const innings = ds[ds.length - 1]?.innings;
  const now = ds.filter(d => d.innings === innings);
  const names = [...new Set(now.map(d => d.striker))];
  const name = names.includes(who) ? who : '';
  const shots = now.filter(d => (!name || d.striker === name) && d.runs > 0);
  const R = 140, C = 150, bat = C + 14;
  const end = (d: Delivery) => {
    const a = (d.angle * Math.PI) / 180;
    // Distances are from the bat, which sits just below the centre, so clip to the rope.
    let k = Math.min(1, d.distance / 70) * R;
    const dx = Math.sin(a), dy = -Math.cos(a), oy = bat - C;
    const edge = -oy * dy + Math.sqrt(Math.max(0, (oy * dy) ** 2 - (oy * oy - R * R)));
    if (d.runs >= 4) k = d.runs === 6 ? edge + 8 : edge;
    k = Math.min(k, d.runs === 6 ? edge + 8 : edge);
    return [C + dx * k, bat + dy * k];
  };
  const off = shots.filter(d => (d.leftHanded ? -d.angle : d.angle) > 0).reduce((n, d) => n + d.runs, 0);
  const total = shots.reduce((n, d) => n + d.runs, 0);
  return (
    <figure className="panel">
      <header>
        <div><h3>Where the runs went</h3><p className="cap">{total ? `${Math.round((off / total) * 100)}% on the off side, ${100 - Math.round((off / total) * 100)}% on the leg side` : 'No runs off the bat yet'}</p></div>
        <select className="pick" aria-label="Batter" value={name} onChange={e => setWho(e.target.value)}><option value="">All batters</option>{names.map(n => <option key={n}>{n}</option>)}</select>
      </header>
      <svg className="chart" viewBox="0 0 300 300" style={{ maxWidth: 380, marginInline: 'auto' }} role="img" aria-label={`${plural(shots.length, 'scoring shot')}`}>
        <defs><clipPath id="oval"><circle cx={C} cy={C} r={R} /></clipPath></defs>
        <circle cx={C} cy={C} r={R} fill="#3c8f46" />
        <g clipPath="url(#oval)" fill="#48a052">{Array.from({ length: 6 }, (_, i) => <rect key={i} x={i * 50 + 8} y="0" width="25" height="300" />)}</g>
        <circle cx={C} cy={C} r={R - 2} fill="none" stroke="#fff" strokeWidth="2" />
        <ellipse cx={C} cy={C} rx="58" ry="66" fill="none" stroke="#fff" strokeOpacity=".5" strokeDasharray="3 5" />
        <rect x={C - 5} y={C - 22} width="10" height="44" fill="#e3cf9f" />
        {shots.map(d => { const [x2, y2] = end(d); const k = outcome(d).kind; const c = d.runs === 6 ? '#8f5bff' : d.runs === 4 ? '#ffd21f' : '#fff';
          return <line key={d.seq} x1={C} y1={bat} x2={x2} y2={y2} stroke={c} strokeWidth={k === 'run' ? 1.3 : 2.6} strokeOpacity={k === 'run' ? .75 : 1} strokeLinecap="round" style={{ cursor: 'pointer' }} onClick={() => showAgain(d)}><title>{`${d.striker}, ${d.shot} for ${d.runs}. Click to replay.`}</title></line>; })}
        <circle cx={C} cy={bat} r="3.5" fill="#c8102e" />
      </svg>
      <div className="legend" style={{ justifyContent: 'center', marginTop: 14 }}>{([['Six', '#8f5bff'], ['Four', '#ffd21f'], ['Run', '#ffffff']] as const).map(([t, c]) => <span key={t}><i style={{ '--c': c, outline: '3px solid #3c8f46' } as React.CSSProperties} />{t}</span>)}</div>
    </figure>
  );
}

/** Where each ball pitched. The stumps are at the bottom, short balls near the top. */
function PitchMap({ ds }: { ds: Delivery[] }) {
  const [who, setWho] = useState('');
  const innings = ds[ds.length - 1]?.innings;
  const now = ds.filter(d => d.innings === innings);
  const names = [...new Set(now.map(d => d.bowler))];
  const name = names.includes(who) ? who : '';
  const balls = now.filter(d => !name || d.bowler === name);
  const W = 300, H = 300, len = 14;
  const x = (m: number) => W / 2 + Math.max(-1.7, Math.min(1.7, m)) * 62;
  const y = (m: number) => H - 34 - (Math.max(0, Math.min(len, m)) / len) * (H - 56);
  const zones: [number, number, string][] = [[0, 2, 'Yorker'], [2, 6, 'Full'], [6, 8.5, 'Good length'], [8.5, 14, 'Short']];
  const dots = balls.filter(d => d.totalRuns === 0).length;
  return (
    <figure className="panel">
      <header>
        <div><h3>Where they are bowling</h3><p className="cap">{balls.length ? `${plural(dots, 'dot ball')} from ${balls.length}` : 'No balls bowled yet'}</p></div>
        <select className="pick" aria-label="Bowler" value={name} onChange={e => setWho(e.target.value)}><option value="">All bowlers</option>{names.map(n => <option key={n}>{n}</option>)}</select>
      </header>
      <svg className="chart" viewBox={`-26 0 ${W + 26} ${H}`} style={{ maxWidth: 400, marginInline: 'auto' }} role="img" aria-label={`Pitch map of ${plural(balls.length, 'ball')}`}>
        <rect x={x(-1.52)} width={x(1.52) - x(-1.52)} y="8" height={H - 22} fill="#ead9b0" />
        {zones.map(([a, b, label], i) => <g key={label}><rect x={x(-1.52)} width={x(1.52) - x(-1.52)} y={y(b)} height={y(a) - y(b)} fill="#b98f45" opacity={i === 2 ? .3 : i % 2 ? .1 : .02} /><text x={x(-1.52) - 9} y={(y(a) + y(b)) / 2 + 4} textAnchor="end">{label}</text></g>)}
        <line x1={x(-1.32)} x2={x(1.32)} y1={y(1.22)} y2={y(1.22)} stroke="#fff" strokeWidth="2" />
        {[-0.114, 0, 0.114].map(s => <line key={s} x1={x(s)} x2={x(s)} y1={H - 34} y2={H - 14} stroke="#17120e" strokeWidth="3" strokeLinecap="round" />)}
        {balls.map(d => { const { kind, label } = outcome(d);
          return <circle key={d.seq} cx={x(d.leftHanded ? -d.pitchX : d.pitchX)} cy={y(d.pitchY)} r={kind === 'wicket' ? 6.5 : 4.6} fill={KIND[kind]} stroke={kind === 'four' ? '#17120e' : '#fff'} strokeWidth="1.2" style={{ cursor: 'pointer' }} onClick={() => showAgain(d)}><title>{`${d.bowler} to ${d.striker}, ${label}. Click to replay.`}</title></circle>; })}
      </svg>
      <div className="legend" style={{ justifyContent: 'center', marginTop: 14 }}>{([['wicket', 'Wicket'], ['six', 'Six'], ['four', 'Four'], ['run', 'Runs'], ['dot', 'Dot']] as const).map(([k, t]) => <span key={k}><i className="o" style={{ '--c': KIND[k] } as React.CSSProperties} />{t}</span>)}</div>
    </figure>
  );
}
