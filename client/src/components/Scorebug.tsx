'use client';
import { surname, TEAMS } from '@/lib/derive';
import { useLive } from '@/lib/store';
import { Roll, Token } from './bits';
import { Crest } from './Icon';

export function Scorebug() {
  const s = useLive(l => l.state?.score);
  if (!s) {
    return (
      <div className="bug-grid" aria-busy="true" aria-label="Loading the score">
        <div style={{ background: 'var(--pine)', color: '#fff', minHeight: 96 }}><span className="fig" style={{ fontSize: '2rem' }}>Finding the score</span></div>
        <div><span className="skel" style={{ height: 20, marginBottom: 8 }} /><span className="skel" style={{ height: 20 }} /></div>
        <div><span className="skel" style={{ height: 20 }} /></div>
        <div className="ovr"><span className="skel" style={{ height: 34 }} /></div>
        <div className="eq" />
      </div>
    );
  }
  const slots = s.thisOver.length + Math.max(0, 6 - s.thisOver.filter(b => !/wd|nb/.test(b.label)).length);
  const legal = s.thisOver.filter(b => !/wd|nb/.test(b.label)).length;
  const batters = [s.striker, s.nonStriker].sort((a, b) => (a.name < b.name ? -1 : 1)); // fixed order, so the pair does not jump when strike changes
  return (
    <div className="bug-grid">
      <div className={`total ${s.battingTeam}`}>
        <span className="hide-s"><Crest team={s.battingTeam} size={52} /></span>
        <span className="score fig"><Roll value={s.runs} />/<Roll value={s.wickets} /></span>
        <span className="meta"><b>{TEAMS[s.battingTeam].short}</b><span className="tnum">{s.overs} overs</span></span>
      </div>
      <div className="bats">
        <div className="pair">
          {batters.map(b => {
            const on = b.name === s.striker.name;
            return [
              <span key={`${b.name}n`} className={`n${on ? ' on' : ''}`}>{surname(b.name)}{on && <span className="sr">, on strike</span>}</span>,
              <span key={`${b.name}r`} className="r fig">{b.runs}</span>,
              <span key={`${b.name}b`} className="b tnum" aria-label={`${b.balls} balls`}>{b.balls}</span>,
            ];
          })}
        </div>
      </div>
      <div className="bowl">
        <div className="pair">
          <span className="n" style={{ fontWeight: 640 }}>{surname(s.bowler.name)}</span>
          <span className="r fig">{s.bowler.wickets}/{s.bowler.runs}</span>
          <span className="b tnum" aria-label={`${s.bowler.overs} overs`}>{s.bowler.overs}</span>
        </div>
        <span className="lbl">Stand of {s.partnership.runs} from {s.partnership.balls}</span>
      </div>
      <div className="ovr">
        <span className="lbl">This over</span>
        <div className="over-row">
          {s.thisOver.map((b, i) => <Token key={i} small={slots > 7} label={b.label} kind={b.kind} fresh={i === s.thisOver.length - 1} />)}
          {Array.from({ length: Math.max(0, 6 - legal) }, (_, i) => <span key={`t${i}`} className={`tok todo${slots > 7 ? ' s' : ''}`} aria-hidden="true" />)}
        </div>
      </div>
      <div className="eq">
        {s.target && s.need !== null ? (
          <><span className="big fig">Need {Math.max(0, s.need)}</span><span className="lbl tnum">from {s.ballsLeft} balls</span></>
        ) : (
          <><span className="big fig">{s.runRate.toFixed(2)}</span><span className="lbl">runs an over</span></>
        )}
      </div>
    </div>
  );
}
