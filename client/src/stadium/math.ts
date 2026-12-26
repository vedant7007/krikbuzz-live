/**
 * World layout and small maths helpers shared by every module.
 *
 * World axes, in metres: Y is up, the pitch runs along Z.
 * The bowler is at -Z, the striker at +Z. Seen from above with the bowler at
 * the top, +X is on the right, which matches the angle convention of Delivery.
 */
import { Vector3 } from 'three';

export const ROPE = 70;           // boundary radius around the middle of the pitch
export const STUMPS_Z = 10.06;    // half of 22 yards
export const CREASE_Z = STUMPS_Z - 1.22;
export const FIG = 1.36;          // people, stumps and bat are drawn slightly over life size so they read on a phone

export const DEG = Math.PI / 180;

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 0 before a, 1 after b, straight line between. */
export const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
export const easeOut = (t: number, p = 2) => 1 - Math.pow(1 - clamp(t, 0, 1), p);

/** Small seeded generator: the same ground, crowd and city every time. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Distance from (x, z) to the rope along a unit direction. */
export function toRope(x: number, z: number, dx: number, dz: number, radius = ROPE): number {
  const b = x * dx + z * dz;
  return -b + Math.sqrt(Math.max(0, b * b - (x * x + z * z - radius * radius)));
}

/** Critically damped spring on a number: smooth, never overshoots, frame rate independent. */
export class Spring {
  v = 0;
  constructor(public x = 0) {}
  set(x: number) { this.x = x; this.v = 0; }
  /** `time` is roughly how long it takes to reach the goal, in seconds. */
  to(goal: number, time: number, dt: number): number {
    const w = 2 / Math.max(0.0001, time);
    const e = Math.exp(-w * dt);
    const d = this.x - goal;
    const k = (this.v + w * d) * dt;
    this.v = (this.v - w * k) * e;
    this.x = goal + (d + k) * e;
    return this.x;
  }
}

export class Spring3 {
  x = new Spring(); y = new Spring(); z = new Spring();
  set(v: Vector3) { this.x.set(v.x); this.y.set(v.y); this.z.set(v.z); }
  to(goal: Vector3, time: number, dt: number, out: Vector3): Vector3 {
    return out.set(this.x.to(goal.x, time, dt), this.y.to(goal.y, time, dt), this.z.to(goal.z, time, dt));
  }
}
