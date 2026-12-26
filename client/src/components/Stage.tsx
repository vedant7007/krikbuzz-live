'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraMode, Stadium } from '@/stadium';
import { howOut, outcome, surname, TEAMS } from '@/lib/derive';
import { onShowAgain } from '@/lib/replay';
import { playBall, setSound } from '@/lib/sound';
import { store, useLive } from '@/lib/store';
import type { Delivery } from '@/lib/types';
import { Icon } from './Icon';
import { Scorebug } from './Scorebug';
import { ShareButton } from './ShareButton';

const CAMERAS: [CameraMode, string][] = [['broadcast', 'TV'], ['bowler', 'Bowler'], ['top', 'Top'], ['drone', 'Drone']];

/** The live 3D ground with the score over it. The ground is loaded after the page is usable. */
export function Stage() {
  const box = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bug = useRef<HTMLDivElement>(null);
  const ground = useRef<Stadium | null>(null);
  const onScreen = useRef(true);
  const replayUntil = useRef(0);
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  const [camera, setCamera] = useState<CameraMode>('broadcast');
  const [shots, setShots] = useState(false);
  const [sound, setSoundOn] = useState(false);
  const [again, setAgain] = useState<Delivery | null>(null);

  const state = useLive(l => l.state);
  const event = useLive(l => l.lastEvent);
  const batting = state?.score.battingTeam;

  useEffect(() => {
    let gone = false;
    let stadium: Stadium | null = null;
    const el = box.current!, cv = canvas.current!;
    const cleanups: (() => void)[] = [];

    const boot = async () => {
      try {
        const { createStadium } = await import('@/stadium');
        if (gone) return;
        stadium = createStadium(cv, { reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, colors: { GOL: '#f5a300', KON: '#2340e8' } });
      } catch (e) {
        console.warn('3D ground unavailable, showing the flat view', e);
        if (!gone) setFlat(true);
        return;
      }
      ground.current = stadium;
      const fit = () => {
        const w = el.clientWidth, h = el.clientHeight;
        stadium!.resize(w, h, Math.min(devicePixelRatio || 1, 2));
        stadium!.setInsets({ top: 64, right: 0, bottom: bug.current?.offsetHeight ?? 110, left: 0 });
      };
      const ro = new ResizeObserver(fit);
      ro.observe(el);
      if (bug.current) ro.observe(bug.current);
      fit();
      const st = store.get().state;
      if (st) stadium.setBatting(st.score.battingTeam);

      const pause = () => stadium!.setPaused(!onScreen.current || document.hidden);
      const io = new IntersectionObserver(([e]) => { onScreen.current = e.isIntersecting; pause(); });
      io.observe(el);
      document.addEventListener('visibilitychange', pause);
      cleanups.push(() => ro.disconnect(), () => io.disconnect(), () => document.removeEventListener('visibilitychange', pause));

      cleanups.push(store.onDelivery(d => {
        if (!onScreen.current || Date.now() < replayUntil.current) return 0;
        const { contactMs } = stadium!.play(d);
        playBall(outcome(d).kind, contactMs / 1000);
        return contactMs;
      }));
      cleanups.push(store.onCheer((team, n) => stadium!.cheer(team, n)));
      cleanups.push(onShowAgain(d => {
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!onScreen.current) scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
        const wait = onScreen.current ? 0 : 550;
        replayUntil.current = Date.now() + wait + 3000;
        setAgain(d);
        setTimeout(() => {
          if (gone) return;
          stadium!.setPaused(false);
          const { contactMs } = stadium!.play(d);
          playBall(outcome(d).kind, contactMs / 1000);
        }, wait);
        setTimeout(() => { if (!gone) setAgain(null); }, wait + 3000);
      }));
      setReady(true);
    };
    // Let the score, text and controls paint first.
    const hasIdle = 'requestIdleCallback' in window; // missing in Safari
    const idle = hasIdle ? requestIdleCallback(() => void boot(), { timeout: 600 }) : setTimeout(() => void boot(), 120);
    return () => {
      gone = true;
      if (hasIdle) cancelIdleCallback(idle as number); else clearTimeout(idle as number);
      cleanups.forEach(f => f());
      stadium?.dispose();
      ground.current = null;
    };
  }, []);

  useEffect(() => { if (ready && batting) ground.current?.setBatting(batting); }, [ready, batting]);
  useEffect(() => { if (ready) ground.current?.setCamera(camera, true); }, [ready, camera]);
  const count = state?.deliveries.length ?? 0;
  useEffect(() => {
    if (!ready) return;
    const inn = store.get().state?.score.innings;
    ground.current?.setWagon((store.get().state?.deliveries ?? []).filter(d => d.innings === inn), shots);
  }, [ready, shots, count]);

  const toggleShots = useCallback(() => {
    setShots(s => { if (!s) setCamera('top'); return !s; });
  }, []);

  const d = event?.delivery;
  const kind = d ? outcome(d).kind : null;
  const call = !again && d && (kind === 'four' || kind === 'six' || kind === 'wicket') ? kind : null;

  return (
    <section className="stage" ref={box} id="live" aria-label="Live match">
      <canvas ref={canvas} className={ready ? 'on' : ''} role="img" aria-label="A 3D view of the ground showing each ball as it is played" />
      <div className="top">
        <div className="wrap">
          <div className="stage-title">
            <h1><span className="hide-s">Golconda </span>Comets v <span className="hide-s">Konkan </span>Tides</h1>
            <p>{state ? `Match ${state.game} at the ${state.match.venue}` : 'Twenty overs a side, all day, every day'}</p>
          </div>
          <div className="stage-tools">
            {!flat && <>
              <div className="seg" role="group" aria-label="Camera">
                {CAMERAS.map(([id, label]) => <button key={id} aria-pressed={camera === id} onClick={() => setCamera(id)}>{label}</button>)}
              </div>
              <button className="tool" aria-pressed={shots} onClick={toggleShots} aria-label="Show every shot of this innings"><Icon name="shots" /><span className="txt">Shots</span></button>
            </>}
            <button className="tool" aria-pressed={sound} aria-label="Match sound" onClick={() => { setSound(!sound); setSoundOn(!sound); }}><Icon name={sound ? 'sound' : 'mute'} /></button>
            <ShareButton />
            <button className="tool" onClick={() => dispatchEvent(new Event('kb-tour'))} aria-label="What is all this? Take the tour" title="What is all this?"><Icon name="help" /></button>
          </div>
        </div>
      </div>
      {again && <div className="replay-flag" role="status">Replay: {again.over}.{again.ball}, {surname(again.bowler)} to {surname(again.striker)}</div>}
      {call && d && (
        <div className="callout" key={event!.id} aria-hidden="true"
          style={{ '--call': call === 'wicket' ? 'var(--cherry)' : call === 'six' ? 'var(--plum)' : 'var(--four)', '--on-call': call === 'four' ? '#17120e' : '#fff' } as React.CSSProperties}>
          <span>{call === 'wicket' ? 'Out!' : call === 'six' ? 'Six!' : 'Four!'}</span>
          <small><b>{call === 'wicket' ? `${d.dismissed}, ${howOut(d)}` : `${d.striker}, ${d.shot}`}</b></small>
        </div>
      )}
      <div className="bug" ref={bug}><div className="wrap"><Scorebug /></div></div>
      <span className="sr">{batting ? `${TEAMS[batting].name} batting` : ''}</span>
    </section>
  );
}
