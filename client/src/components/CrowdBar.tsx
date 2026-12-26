'use client';
import { useRef, useState } from 'react';
import { otherTeam, TEAMS } from '@/lib/derive';
import { store, useLive } from '@/lib/store';
import type { TeamId } from '@/lib/types';
import { Crest } from './Icon';

function Cheer({ team }: { team: TeamId }) {
  const [flies, setFlies] = useState<{ id: number; dx: number }[]>([]);
  const n = useRef(0);
  const press = () => {
    store.cheer(team);
    navigator.vibrate?.(12);
    const id = ++n.current;
    setFlies(f => [...f.slice(-9), { id, dx: Math.random() * 60 - 30 }]);
    setTimeout(() => setFlies(f => f.filter(x => x.id !== id)), 800);
  };
  return (
    <button className={`cheer ${team}`} onClick={press} title={`Make the ${TEAMS[team].short} end of the stand jump, for everyone watching`}>
      <Crest team={team} size={26} />Cheer {TEAMS[team].short}
      {flies.map(f => <span key={f.id} className="fly fig" style={{ '--dx': `${f.dx}px` } as React.CSSProperties} aria-hidden="true">+1</span>)}
    </button>
  );
}

/** Win chance, with a button at each end that really moves that team's part of the crowd on every fan's screen. */
export function CrowdBar() {
  const s = useLive(l => l.state?.score);
  const bat = s?.battingTeam ?? 'GOL';
  const p = s ? Math.round(s.winProbability) : 50;
  const pct: Record<TeamId, number> = bat === 'GOL' ? { GOL: p, KON: 100 - p } : { GOL: 100 - p, KON: p };
  let story = 'Win chance';
  if (s?.first && s.target) story = `${TEAMS[bat].short} are chasing ${s.target}. ${TEAMS[otherTeam(bat)].short} made ${s.first.runs}/${s.first.wickets}`;
  else if (s) story = `${TEAMS[bat].short} are batting first`;
  return (
    <section className="crowd on-dark" aria-label="Win chance and crowd">
      <div className="wrap">
        <Cheer team="GOL" />
        <div className="win">
          <div className="nums">
            <span><b className="fig">{pct.GOL}%</b><span className="hide-s">Comets win</span></span>
            <span className="mid hide-s">{story}</span>
            <span><span className="hide-s">Tides win</span> <b className="fig" style={{ marginRight: 0 }}>{pct.KON}%</b></span>
          </div>
          <div className="bar" role="img" aria-label={`Win chance: Comets ${pct.GOL} percent, Tides ${pct.KON} percent`}>
            <span className="GOL" style={{ flexGrow: pct.GOL }} /><span className="KON" style={{ flexGrow: pct.KON }} />
          </div>
        </div>
        <Cheer team="KON" />
      </div>
    </section>
  );
}
