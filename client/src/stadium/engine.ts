/**
 * Puts the modules together and runs the loop: advance everything to "now", draw once.
 * advance() and render() are separate so that a test can freeze any moment.
 */
import { NeutralToneMapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import type { Delivery, TeamId } from '../lib/types';
import { Ball } from './ball';
import { CameraRig } from './camera';
import { END_REAL, RELEASE, flight, makePlan, toReal, toStory, type Plan } from './choreography';
import { createCrowd, type Crowd } from './crowd';
import { createGround } from './ground';
import { DEG, clamp, lerp, ramp, smooth } from './math';
import { Players } from './players';
import { noiseTexture, shared } from './shading';
import { createScenery, type Scenery } from './stands';
import type { CameraMode, Insets, Stadium, StadiumOptions } from './types';
import { Wagon } from './wagon';
import { Wicket } from './wicket';

/** What each quality level may spend. The engine steps down when frames take too long. */
const TIERS = [
  { dpr: 1.75, crowd: 1 }, { dpr: 1.35, crowd: 0.75 }, { dpr: 1, crowd: 0.5 }, { dpr: 0.75, crowd: 0.35 },
];

export class StadiumEngine implements Stadium {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly rig: CameraRig;
  plan: Plan | null = null;
  tier = 0;
  private startedAt = 0;
  private noise = noiseTexture();
  private ground = createGround(this.noise);
  private scenery: Scenery;
  private crowd: Crowd;
  private players: Players;
  private ball = new Ball();
  private wicket = new Wicket();
  private wagon = new Wagon();
  private still: boolean;
  private raf = 0;
  private running = false;
  private paused = false;
  private lost = false;
  private dead = false;
  private last = 0;
  private slow = 0;
  private frames = 0;
  private average = 16;
  private w = 1; private h = 1; private dpr = 1;
  private celebrated = false;
  private rose = false;
  private batting: TeamId = 'GOL';
  private readonly at = new Vector3();
  private readonly gap = new Vector3();

  constructor(private canvas: HTMLCanvasElement, opts: StadiumOptions) {
    this.still = !!opts.reducedMotion;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    // Khronos neutral: rolls off highlights but leaves the greens as saturated as painted.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.scenery = createScenery(opts.colors);
    this.crowd = createCrowd(opts.colors);
    this.players = new Players(this.batting, this.still);
    this.rig = new CameraRig(this.still);
    this.scene.add(this.scenery.group, this.ground, this.crowd.group, this.players.figures.group, this.wicket.group, this.wagon.mesh, this.ball.group);
    // Phones start one level down; the frame timer corrects a wrong guess.
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) this.tier = 1;
    this.applyTier();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.last = this.clock();
  }

  /* ---------------------------------------------------------- public API --- */

  /** Wall clock, so that a ball played while paused is simply over by the time the loop resumes. */
  clock: () => number = () => performance.now();

  play(d: Delivery): { contactMs: number; endMs: number } {
    const now = this.clock();
    if (d.battingTeam !== this.batting) this.setBatting(d.battingTeam);
    const p = makePlan(d);
    this.plan = p;
    this.startedAt = now;
    this.celebrated = this.rose = false;
    this.players.start(p);
    this.ball.start(p);
    this.wicket.start(p);
    this.scenery.flash('idle', 0);
    this.scenery.screen('GOLCONDA v KONKAN', 'LIVE', `OVER ${d.over}.${d.ball}`, '#FFD21F');
    this.speed = Math.round(d.speedKph);
    this.label = d.extraType === 'wide' ? 'WIDE' : d.extraType === 'noball' ? 'NO BALL' : String(d.totalRuns);
    if (this.still) { this.finishAtOnce(p); this.draw(); }
    const contactStory = p.kind === 'leave' || p.kind === 'stumped' ? p.tStop : p.tContact;
    return { contactMs: Math.round(clamp(contactStory === p.tContact ? toReal(contactStory) : contactStory + 62, 550, 750)), endMs: END_REAL };
  }

  setBatting(team: TeamId): void { this.batting = team; this.players.setBatting(team); if (this.still) this.draw(); }

  setWagon(ds: Delivery[], visible: boolean): void {
    this.wagon.set(ds, visible, this.clock() / 1000, this.still);
    if (this.still) { this.wagon.settle(); this.draw(); }
  }

  setCamera(mode: CameraMode, animate = true): void {
    // Reduced motion keeps still pictures: the view may change, but without a move.
    this.rig.setMode(mode, animate);
    if (this.still) this.draw();
  }

  cheer(team: TeamId, count: number): void { if (!this.still && count > 0) this.crowd.cheer(team, count); }

  resize(w: number, h: number, dpr: number): void {
    this.w = Math.max(1, w); this.h = Math.max(1, h); this.dpr = dpr || 1;
    this.applyTier();
    this.rig.resize(this.w, this.h);
    this.ball.setSize(this.w, this.h); this.wagon.setSize(this.w, this.h);
    this.draw();
  }

  setInsets(i: Insets): void { this.rig.setInsets(i); if (this.still) this.draw(); }

  setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.stop(); else this.start();
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = true;
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.scenery.dispose(); this.crowd.dispose(); this.players.dispose(); this.ball.dispose(); this.wicket.dispose(); this.wagon.dispose();
    this.ground.geometry.dispose(); (this.ground.material as { dispose(): void }).dispose(); this.noise.dispose();
    this.renderer.dispose();
  }

  /* ---------------------------------------------------------------- loop --- */

  start(): void {
    if (this.running || this.paused || this.lost || this.dead) return;
    if (this.still) { this.draw(); return; }
    this.running = true;
    this.last = this.clock();
    this.raf = requestAnimationFrame(this.frame);
  }
  private stop(): void { this.running = false; cancelAnimationFrame(this.raf); }

  private frame = (): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = this.clock(), took = now - this.last;
    this.last = now;
    this.advance(now, Math.min(took, 100) / 1000);
    this.draw();
    this.measure(took);
  };

  /** Steps quality down when the average frame is slow for a while. Never bounces back up. */
  private measure(took: number): void {
    if (took > 1200) return; // the tab was hidden
    this.average += (Math.min(took, 250) - this.average) * 0.08;
    if (++this.frames < 45) return; // shaders are still compiling
    this.slow = this.average > 27 ? this.slow + 1 : 0;
    if (this.slow > 40 && this.tier < TIERS.length - 1) {
      this.tier++; this.slow = 0; this.frames = 0; this.average = 16;
      this.applyTier();
    }
  }

  private applyTier(): void {
    const t = TIERS[this.tier];
    this.renderer.setPixelRatio(Math.min(this.dpr, t.dpr));
    this.renderer.setSize(this.w, this.h, false);
    this.crowd.setDensity(t.crowd);
  }

  private onLost = (e: Event): void => { e.preventDefault(); this.lost = true; this.stop(); };
  private onRestored = (): void => { this.lost = false; if (!this.paused) this.start(); };

  /** Moves the whole scene to time `now` (ms). */
  advance(now: number, dt: number): void {
    shared.uTime.value = (now / 1000) % 3600;
    const p = this.plan;
    const s = p ? toStory(now - this.startedAt, p.tContact) : 0;
    const at = this.whereIsTheBall(p, s);
    this.players.update(at, s, dt);
    this.rig.update(p, s, at, dt);
    this.ball.update(p, s, dt, at, this.rig.camera.position, this.rig.pixel);
    this.wicket.update(p ? s : 0);
    this.wagon.update(now / 1000, dt);
    if (p) this.celebrate(p, s);
    this.crowd.update(dt);
    this.scenery.update(dt);
  }

  draw(): void { if (!this.lost && !this.dead) this.renderer.render(this.scene, this.rig.camera); }

  /** Ball position for any moment: in a hand, in flight, thrown back, or null when it is out of sight. */
  private whereIsTheBall(p: Plan | null, s: number): Vector3 | null {
    const at = this.at, hand = this.players.bowlingHand;
    if (!p || s < RELEASE) return at.copy(hand);
    if (s > p.tEnd + 350) return at.copy(hand); // back with the bowler
    if (s <= p.tStop) {
      flight(p, s, at);
      if (s < RELEASE + 90) { this.gap.subVectors(this.releasedFrom, p.release); at.addScaledVector(this.gap, 1 - ramp(RELEASE, RELEASE + 90, s)); }
      return at;
    }
    if (p.kind === 'six') return s < p.tStop + 160 ? flight(p, p.tStop, at) : null;
    if (p.kind === 'four' || p.kind === 'bowled' || p.kind === 'lbw' || (p.kind === 'run' && p.length < 4)) return s < p.tEnd - 100 ? flight(p, p.tStop, at) : null;
    const held = this.players.fieldingHand;
    if (!p.throws || s < p.tThrow) {
      flight(p, p.tStop, at);
      return at.lerp(held, smooth(p.tStop, p.tStop + 90, s));
    }
    if (s < p.tBack) {
      const u = ramp(p.tThrow, p.tBack, s);
      at.lerpVectors(this.thrownFrom, p.throwTo, u);
      at.y += 4 * u * (1 - u) * clamp(p.length * 0.05, 0.4, 3);
      return at;
    }
    return p.kind === 'runout' && s < p.tBack + 300 ? at.set(p.throwTo.x, lerp(0.6, 0.1, ramp(0, 250, s - p.tBack)), p.throwTo.z + (s - p.tBack) * 0.012) : null;
  }
  private get releasedFrom(): Vector3 { return this.players.releasePoint; }
  private get thrownFrom(): Vector3 { return this.players.throwPoint; }

  private speed = 0;
  private label = '';

  /** Crowd, boards and screens react at the right moment of the ball. */
  private celebrate(p: Plan, s: number): void {
    const angle = p.deg * DEG;
    if (p.kind === 'six' && !this.rose && s > p.tContact + 420) { this.rose = true; this.crowd.cheer(p.batting, 7); }
    if (this.celebrated) return;
    const when = p.kind === 'four' ? p.tStop - 420 : p.boundary || p.signal === 'out' ? p.tStop : p.tEnd - 200;
    if (s < when) return;
    this.celebrated = true;
    const pace = `${this.speed} KPH`;
    if (p.kind === 'six') { this.crowd.wave(angle, p.batting, 1); this.scenery.flash('six', angle); this.scenery.screen(pace, 'SIX', 'INTO THE STANDS', '#A98BFF'); } else if (p.kind === 'four') { this.crowd.wave(angle, p.batting, 0.8); this.scenery.flash('four', angle); this.scenery.screen(pace, 'FOUR', 'TO THE ROPE', '#FFD21F'); } else if (p.signal === 'out') {
      const field: TeamId = p.batting === 'GOL' ? 'KON' : 'GOL';
      this.crowd.wave(angle, field, 0.9); this.scenery.flash('wicket', angle); this.scenery.screen(pace, 'OUT', p.kind.toUpperCase().replace('RUNOUT', 'RUN OUT'), '#FF5A6E');
    } else this.scenery.screen('LAST BALL', this.label, pace, '#FFFFFF');
  }

  /** Reduced motion: no animation, just the finished path on a still picture. */
  private finishAtOnce(p: Plan): void {
    this.advance(this.startedAt + END_REAL - 300, 0);
    this.ball.finish(p);
  }
}
