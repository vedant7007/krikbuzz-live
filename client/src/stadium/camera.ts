/**
 * Four camera operators. Each one works out where the camera should be and what it
 * looks at; critically damped springs do the moving, so there are no cuts and no
 * overshoot. Changing mode cross-fades from the last picture to the new operator.
 */
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { OPEN_CENTRE } from './bowl';
import { flight, type Plan } from './choreography';
import { DEG, Spring, Spring3, clamp, lerp, smooth } from './math';
import type { CameraMode, Insets } from './types';

const UP = new Vector3(0, 1, 0), NORTH = new Vector3(0, 0, -1);
const goal = new Vector3(), look = new Vector3(), eye = new Vector3(), aim = new Vector3(), ahead = new Vector3();
const m = new Matrix4(), q = new Quaternion();

export class CameraRig {
  readonly camera = new PerspectiveCamera(30, 1, 1, 2600);
  /** World size of one pixel at a distance of 1 m. */
  pixel = 0.001;
  mode: CameraMode = 'broadcast';
  private pos = new Spring3();
  private at = new Spring3();
  private fov = new Spring(27);
  private from = { pos: new Vector3(), quat: new Quaternion(), fov: 27 };
  private blend = 1;
  private orbit = -0.6;
  private view = 27;
  private w = 1; private h = 1;
  private inset: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private time = 0;
  /** True while zooming in on a broken wicket: everything moves faster. */
  private tight = false;

  constructor(private still: boolean) { this.jump(); }

  setMode(mode: CameraMode, animate: boolean): void {
    if (mode === this.mode && animate) return;
    this.mode = mode;
    if (animate && !this.still) {
      this.from.pos.copy(this.camera.position); this.from.quat.copy(this.camera.quaternion); this.from.fov = this.view;
      this.blend = 0;
    } else this.blend = 1;
    this.jump();
  }

  /** Puts the springs of the current operator straight on their goals. */
  jump(): void {
    const f = this.operate(null, 0, null, 0);
    this.pos.set(goal); this.at.set(look); this.fov.set(f);
    eye.copy(goal); aim.copy(look);
    this.write(0);
  }

  resize(w: number, h: number): void { this.w = Math.max(1, w); this.h = Math.max(1, h); this.project(); if (this.still) this.jump(); }
  setInsets(i: Insets): void { this.inset = { ...i }; this.project(); if (this.still) this.jump(); }

  private get freeW(): number { return Math.max(80, this.w - this.inset.left - this.inset.right); }
  private get freeH(): number { return Math.max(80, this.h - this.inset.top - this.inset.bottom); }

  /** Vertical angle for the free area that shows at least `v` degrees of height and `width` degrees of width. */
  private fit(v: number, width: number): number {
    const a = this.freeW / this.freeH;
    return Math.max(v, (2 * Math.atan(Math.tan((width * DEG) / 2) / a)) / DEG);
  }

  /** Sets goal, look and returns the angle of view for the current mode. */
  private operate(p: Plan | null, s: number, ball: Vector3 | null, dt: number): number {
    this.tight = false;
    const t = this.time;
    if (this.mode === 'top') {
      const half = 19 * DEG, R = 78;
      const fit = Math.min(this.freeW / this.freeH, 1);
      goal.set(0, R / (Math.tan(half) * fit), 0); look.set(0, 0, 0);
      return 38;
    }
    if (this.mode === 'drone') {
      // Swings to and fro across the open end, so the roof never blocks the view.
      this.orbit += dt * 0.09;
      const a = OPEN_CENTRE + Math.sin(this.orbit) * 0.85;
      goal.set(Math.sin(a) * 112, 44, -Math.cos(a) * 112);
      look.set(0, 2, 0);
      if (p && ball && s > p.tContact) look.lerp(ball, 0.22 * smooth(p.tContact, p.tContact + 500, s) * (1 - smooth(p.tEnd - 500, p.tEnd, s)));
      return this.fit(40, 44);
    }
    // How strongly the operator follows the ball: from just after contact until it is dead.
    let follow = 0;
    if (p && ball && s > p.tContact && p.hit) follow = smooth(p.tContact - 10, p.tContact + 340, s) * (1 - smooth(p.tStop + (p.kind === 'six' ? 230 : 90), p.tStop + (p.kind === 'six' ? 520 : 480), s));
    if (this.mode === 'bowler') {
      goal.set(0.2, 2.9, -26.5); look.set(-0.5, 2.0, 9);
      let v = this.fit(21, 20);
      if (p && ball && follow > 0) {
        aim.copy(ball); aim.z = Math.max(aim.z, -4);
        look.lerp(aim, follow * 0.85);
        goal.y += follow * 3.2; goal.z -= follow * 2;
        v = lerp(v, this.fit(34, 34), follow * clamp(p.length / 50, 0, 1));
      }
      return v;
    }
    // Broadcast.
    // Resting shot: end-on and fairly low, so people are large and the roof and sky stay in the picture.
    const tall = smooth(1.5, 0.95, this.freeW / this.freeH);
    goal.set(Math.sin(t * 0.16) * 0.8, 6.5 + Math.sin(t * 0.11) * 0.2, -32);
    look.set(0, lerp(3.3, 2.3, tall), 9);
    let v = this.fit(lerp(28, 26, tall), 19);
    if (p) {
      const push = smooth(-100, p.tContact - 150, s) * (1 - smooth(p.tContact + 80, p.tContact + 500, s));
      v *= 1 - 0.42 * push;
      look.y -= 2.1 * push;
      if (ball && follow > 0) {
        const far = clamp(p.length / 60, 0, 1);
        // Look slightly ahead of the ball, as a good operator does.
        if (s < p.tStop) flight(p, Math.min(p.tStop, s + 220), ahead); else ahead.copy(p.end);
        ahead.y *= 0.72;
        look.lerp(ahead, follow * (0.35 + 0.47 * far + 0.13 * smooth(-12, -50, p.end.z)));
        const near = smooth(-12, -62, p.end.z);           // hit back over the bowler, towards us
        goal.x -= p.dir.x * 15 * follow * far;
        goal.y += follow * (far * (p.kind === 'six' ? 11 : 8) + near * 22);
        goal.z -= follow * far * (15 + near * 57);
        v = lerp(v, this.fit(p.kind === 'six' ? 42 : lerp(27, 33, far), lerp(24, 36, far)), follow);
      }
      if (p.kind === 'bowled' || p.kind === 'lbw' || p.kind === 'stumped' || p.kind === 'runout') {
        // Straight in on the broken wicket.
        const from = p.kind === 'runout' ? p.tThrow - 60 : p.tContact - 40;
        this.tight = s > from && s < p.tEnd - 100;
        const w = smooth(from, from + 260, s) * (1 - smooth(p.tEnd - 250, p.tEnd + 250, s));
        aim.set(0.1, 1.5, 9.8);
        look.lerp(aim, w); v = lerp(v, this.fit(10.5, 8), w);
        goal.x += 3 * w; goal.y += 4 * w; goal.z += 9 * w; // over the bowler's head
      }
    }
    return v;
  }

  update(p: Plan | null, s: number, ball: Vector3 | null, dt: number): void {
    if (this.still) { this.write(0); return; }
    this.time += dt;
    const v = this.operate(p, s, ball, dt);
    // Quick to come home, so that the next ball is always seen from the close position.
    const home = !!p && (s < p.tContact || s > p.tStop + 200);
    const direct = this.mode === 'drone' || this.mode === 'top';
    this.pos.to(goal, direct ? 0.05 : this.tight ? 0.5 : home ? 0.52 : 0.95, dt, eye);
    const busy = !!p && s > p.tContact && s < p.tStop + 200;
    this.at.to(look, this.tight ? 0.32 : busy ? (p.kind === 'six' ? 0.26 : 0.34) : home ? 0.44 : 0.85, dt, aim);
    this.fov.to(v, this.tight ? 0.34 : home ? 0.40 : 0.55, dt);
    this.write(dt);
  }

  private write(dt: number): void {
    const c = this.camera;
    m.lookAt(eye, aim, this.mode === 'top' ? NORTH : UP);
    q.setFromRotationMatrix(m);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 1.5);
      const w = this.blend * this.blend * this.blend * (this.blend * (this.blend * 6 - 15) + 10);
      c.position.lerpVectors(this.from.pos, eye, w);
      c.quaternion.copy(this.from.quat).slerp(q, w);
      this.view = lerp(this.from.fov, this.fov.x, w);
    } else { c.position.copy(eye); c.quaternion.copy(q); this.view = this.fov.x; }
    this.project();
    c.updateMatrixWorld();
  }

  /** The angle of view belongs to the free area; the projection is widened and shifted to put it there. */
  private project(): void {
    const c = this.camera, i = this.inset;
    const t = Math.tan((this.view * DEG) / 2) * (this.h / this.freeH);
    c.fov = clamp((2 * Math.atan(t)) / DEG, 5, 120);
    c.aspect = this.w / this.h;
    this.pixel = (2 * t) / this.h;
    const x = (i.right - i.left) / 2, y = (i.bottom - i.top) / 2;
    if (x || y) c.setViewOffset(this.w, this.h, x, y, this.w, this.h);
    else { c.clearViewOffset(); c.updateProjectionMatrix(); }
  }
}
