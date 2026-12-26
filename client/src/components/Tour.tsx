'use client';
import { useEffect, useState } from 'react';

/** What each part of the match page is. Offered once, never forced, and always there again under "What is all this?". */
const STEPS: [string, string, string][] = [
  ['.stage canvas', 'This is the match', 'A new ball is bowled about every three seconds and you see it happen here. On a bigger screen, the buttons at the top change the camera.'],
  ['.bug', 'This is the score', 'Runs made, then batters out. The circles are the balls of this over: 4 and 6 are big hits, a red W means somebody is out.'],
  ['.crowd', 'This is who is winning', 'The bar shows each side\'s chance right now. Press a cheer button and that half of the crowd jumps on every screen.'],
  ['#predict', 'This is the game you can play', 'Guess how many runs the next over will bring. Right is 10 points, one box off is 3.'],
  ['#talk', 'And this is where people talk', 'Chat with other fans, or switch to "Ask the match" and ask who is playing well. That is everything. Enjoy it.'],
];
const KEY = 'kb-toured';
const remember = () => { try { localStorage.setItem(KEY, '1'); } catch { /* private mode: it will simply ask again */ } };

export function Tour() {
  const [offer, setOffer] = useState(false);
  const [step, setStep] = useState(-1);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  useEffect(() => {
    let seen = true;
    try { seen = !!localStorage.getItem(KEY); } catch { seen = false; }
    const t = setTimeout(() => setOffer(!seen), 900);
    const start = () => { setOffer(false); setStep(0); };
    addEventListener('kb-tour', start);
    return () => { clearTimeout(t); removeEventListener('kb-tour', start); };
  }, []);

  const end = () => { remember(); setOffer(false); setStep(-1); };

  useEffect(() => {
    if (step < 0) return;
    const el = document.querySelector(STEPS[step][0]);
    if (!el) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = el.getBoundingClientRect();
    const room = innerHeight - 300; // keep space for the note at the bottom
    scrollTo({ top: Math.max(0, scrollY + r.top - Math.max(84, (room - r.height) / 2)), behavior: calm ? 'auto' : 'smooth' });
    let frame = 0;
    const follow = () => { const b = el.getBoundingClientRect(); setBox({ top: b.top, left: b.left, width: b.width, height: b.height }); frame = requestAnimationFrame(follow); };
    follow();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { remember(); setStep(-1); } };
    addEventListener('keydown', key);
    return () => { cancelAnimationFrame(frame); removeEventListener('keydown', key); };
  }, [step]);

  if (step >= 0) {
    const [, title, text] = STEPS[step];
    const last = step === STEPS.length - 1;
    return (
      <div className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-h">
        {box && <div className="tour-hole" style={box} aria-hidden="true" />}
        <div className="tour-note">
          <h2 id="tour-h">{title}</h2><p>{text}</p>
          <div><button className="btn" autoFocus key={step} onClick={() => (last ? end() : setStep(step + 1))}>{last ? 'Got it' : 'Next'}</button>
            {!last && <button className="textbtn" onClick={end}>Skip</button>}<span className="muted tnum">{step + 1} of {STEPS.length}</span></div>
        </div>
      </div>
    );
  }
  if (!offer) return null;
  return (
    <div className="hello" role="region" aria-label="First visit"><div className="wrap">
      <p><b>First time here?</b> This is a live match, already under way. Want someone to point out what is what?</p>
      <button className="btn small" onClick={() => { setOffer(false); setStep(0); }}>Show me, 20 seconds</button><button className="textbtn" onClick={end}>No thanks</button>
    </div></div>
  );
}
