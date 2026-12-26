/** Bat and crowd, synthesised in the browser so there is nothing to download. Off until the fan turns it on. */
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let bed: GainNode | null = null;

function burst(at: number, dur: number, freq: number, q: number, peak: number, attack: number) {
  if (!ctx || !noise) return;
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
  const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = freq; band.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(band).connect(g).connect(ctx.destination);
  src.start(at, Math.random()); src.stop(at + dur + 0.05);
}

export function setSound(on: boolean) {
  if (on && !ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 620;
    bed = ctx.createGain(); bed.gain.value = 0;
    src.connect(low).connect(bed).connect(ctx.destination); src.start();
  }
  if (ctx && bed) { void ctx.resume(); bed.gain.setTargetAtTime(on ? 0.022 : 0, ctx.currentTime, 0.4); }
}

export function playBall(kind: string, contactSec: number) {
  if (!ctx) return;
  const t = ctx.currentTime + contactSec;
  if (kind === 'wicket') { burst(t, 0.12, 900, 2, 0.5, 0.002); burst(t + 0.1, 2.4, 780, 0.6, 0.34, 0.25); return; }
  if (kind === 'extra') return;
  burst(t, 0.07, kind === 'dot' ? 1500 : 2100, 3, kind === 'dot' ? 0.18 : 0.5, 0.002);
  if (kind === 'four') burst(t + 0.25, 1.9, 850, 0.6, 0.22, 0.4);
  if (kind === 'six') burst(t + 0.3, 2.5, 950, 0.5, 0.38, 0.6);
}
