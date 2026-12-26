/**
 * Fifteen people and what each of them does during a ball.
 *
 * Actors: 0 and 1 the batters, 2 the bowler, 3 the keeper, 4 to 12 the field,
 * 13 the umpire at the bowler's end, 14 the umpire at square leg.
 * For any story time the plan gives a target place and pose; each actor then moves
 * towards it, with leg movement driven by the speed actually travelled.
 */
import { Vector3 } from 'three';
import type { TeamId } from '../lib/types';
import { BOWLER, FIRST_FIELDER, KEEPER, RELEASE, fieldHomes, running, type Plan } from './choreography';
import { Figures, POSE_SIZE, mixPose, type Gear, type Kit, type Pose } from './figure';
import { CREASE_Z, FIG, STUMPS_Z, clamp, lerp, ramp, smooth, wrapAngle } from './math';
import * as P from './poses';

export const PEOPLE = 15;
const UMPIRE = 13, SQUARE_LEG = 14;
const SKIN = ['#8A5A3C', '#A06A45', '#6F452D', '#94623F', '#7D5035'];
const NUMBERS = [18, 45, 7, 1, 23, 10, 77, 63, 8, 99, 32, 17, 54];
const KITS: Record<TeamId, Omit<Kit, 'skin' | 'number'>> = {
  GOL: { shirt: '#F5A300', trim: '#3A1D5C', trouser: '#3A1D5C', headwear: '#3A1D5C' },
  KON: { shirt: '#2340E8', trim: '#FF7A2F', trouser: '#14207E', headwear: '#14207E' },
};

class Actor {
  readonly at = new Vector3();       // where they are
  readonly goal = new Vector3();     // where the plan wants them
  readonly slip = new Vector3();     // left over from the last ball, fades out quickly
  readonly prev = new Vector3();
  readonly want: Pose = new Float32Array(POSE_SIZE);
  readonly pose: Pose = new Float32Array(POSE_SIZE);
  yaw = 0; yawGoal = 0; speed = 0; phase = Math.random() * 6;
  mirror: 1 | -1 = 1;
  lift = 0;
  /** How quickly the pose follows, per second. */
  snap = 14;
  /** Skip the running cycle (bowler in delivery stride, batter in stance). */
  planted = false;
}

const tmp: Pose = new Float32Array(POSE_SIZE);
const batting: Pose = new Float32Array(POSE_SIZE);

export class Players {
  readonly figures = new Figures(PEOPLE);
  /** Where the bowler's and the fielder's ball hand is, and where it was when the ball left it. */
  readonly bowlingHand = new Vector3();
  readonly releasePoint = new Vector3();
  readonly fieldingHand = new Vector3();
  readonly throwPoint = new Vector3();
  private a = Array.from({ length: PEOPLE }, () => new Actor());
  private striker = 0;
  private plan: Plan | null = null;
  private homes = fieldHomes(1);
  private team: TeamId | null = null;
  private clock = 0;
  private still: boolean;

  constructor(batting0: TeamId, still: boolean) {
    this.still = still;
    this.a.forEach((x, i) => { x.phase = i * 1.7; });
    this.setBatting(batting0);
    this.place(true);
    this.update(null, 0, 0);
  }

  setBatting(team: TeamId): void {
    if (team === this.team) return;
    this.team = team;
    const field: TeamId = team === 'GOL' ? 'KON' : 'GOL';
    for (let i = 0; i < PEOPLE; i++) {
      const gear: Gear = i < 2 ? 'bat' : i === KEEPER ? 'keep' : i >= UMPIRE ? 'umpire' : 'field';
      const kit = i >= UMPIRE ? { shirt: '#E9EEF4', trim: '#C8102E', trouser: '#23272F', headwear: '#F6F1E4' } : KITS[i < 2 ? team : field];
      this.figures.dress(i, gear, { ...kit, skin: SKIN[(i * 3) % SKIN.length], number: i >= UMPIRE ? 0 : NUMBERS[(i + (team === 'GOL' ? 0 : 5)) % NUMBERS.length] });
    }
  }

  start(p: Plan): void {
    // After an odd number of runs the batters have changed ends.
    if (this.plan && this.plan.kind !== 'runout' && this.plan.runs % 2 === 1) this.striker ^= 1;
    this.plan = p;
    this.homes = p.homes;
    this.goals(p, 0);
    for (const x of this.a) x.slip.subVectors(x.at, x.goal);
    this.a[this.striker].mirror = p.mirror;
  }

  /** Position goals for every actor at story time s (s < 0 or no plan: waiting for the ball). */
  private goals(p: Plan | null, s: number): void {
    const a = this.a, m = p ? p.mirror : 1;
    const bat = a[this.striker], non = a[this.striker ^ 1];
    // Batters.
    bat.goal.set(-0.50 * m, 0, CREASE_Z + 0.05);
    non.goal.set(-2.15, 0, -CREASE_Z - 0.35);
    if (p) {
      const u = running(p, s);
      if (p.runs > 0 || p.kind === 'runout') {
        const out = Math.sin(Math.min(1, u) * Math.PI);
        bat.goal.set(lerp(-0.5 * m, 1.9, smooth(0, 0.25, u)) + out * 0.15, 0, lerp(CREASE_Z + 0.05, -CREASE_Z - 0.4, u));
        non.goal.set(-2.15 - out * 0.25, 0, lerp(-CREASE_Z - 0.35, CREASE_Z + 0.3, p.kind === 'runout' ? Math.min(1, u * 0.93) : u));
      } else non.goal.z += smooth(RELEASE - 100, RELEASE + 260, s) * 1.6 * (1 - smooth(p.tStop, p.tStop + 500, s));
      if (p.kind === 'stumped') bat.goal.z -= smooth(RELEASE + 60, p.tContact, s) * 1.5;
      if (p.kind === 'bowled' || p.kind === 'caught' || p.kind === 'lbw' || p.kind === 'stumped') bat.goal.x -= smooth(p.tStop + 500, p.tEnd + 900, s) * 2.4 * m;
    }
    // Bowler: mark, run-up, follow-through, back to the mark.
    const b = a[BOWLER];
    b.goal.set(0.95, 0, -17.4);
    if (p) {
      const run = ramp(0, RELEASE, s), follow = smooth(RELEASE - 30, RELEASE + 620, s);
      let z = lerp(-13.6, -9.55, run) + follow * 3.9;
      let x = lerp(0.98, 0.86, run) + follow * 0.75;
      if (p.fielder === BOWLER) { const w = smooth(RELEASE + 150, p.tStop, s); x = lerp(x, p.fielderTo.x, w); z = lerp(z, p.fielderTo.z, w); }
      if (p.signal === 'out') {
        // Wheels away in celebration, towards the camera.
        const w = smooth(p.kind === 'runout' ? p.tBack : p.tStop, p.tEnd + 300, s);
        x = lerp(x, 4.6, w); z = lerp(z, -13.5, w);
      } else {
        const w = smooth(p.tContact + 850, p.tEnd - 60, s);
        x = lerp(x, 1.05, w); z = lerp(z, -18.4, w);
        z += smooth(p.tEnd - 40, p.tEnd + 420, s) * 4.8;           // already walking in for the next one
        z -= smooth(p.tEnd + 2600, p.tEnd + 5200, s) * 5.4;        // nobody came: back to the mark
      }
      b.goal.set(x, 0, z);
    }
    // Keeper.
    const k = a[KEEPER];
    k.goal.set(0.35 * m, 0, p ? p.keeperZ : STUMPS_Z + 9);
    if (p) {
      if (p.fielder === KEEPER) {
        const w = smooth(p.tContact - 60, p.tStop, s);
        k.goal.x = lerp(k.goal.x, p.fielderTo.x, w); k.goal.z = lerp(k.goal.z, p.kind === 'leave' || p.kind === 'stumped' ? p.keeperZ : p.fielderTo.z, w);
      } else if (p.hit) {
        // Up to the stumps for the throw.
        const w = smooth(p.tContact + 120, p.tStop + 200, s) * (1 - smooth(p.tEnd - 200, p.tEnd + 400, s));
        k.goal.x = lerp(k.goal.x, 0.15, w); k.goal.z = lerp(k.goal.z, STUMPS_Z + 1.35, w);
      }
    }
    // Outfield.
    for (let i = 0; i < this.homes.length; i++) {
      const x = a[FIRST_FIELDER + i], h = this.homes[i];
      x.goal.copy(h);
      const n = Math.hypot(h.x, h.z);
      if (p) {
        if (p.fielder === FIRST_FIELDER + i) {
          const early = smooth(-200, p.tContact - 40, s), go = smooth(p.tContact + 60, p.tStop - (p.kind === 'caught' ? 90 : 10), s);
          x.goal.lerp(p.fielderFrom, early).lerp(p.fielderTo, go);
          x.goal.lerp(h, smooth(p.tEnd + 60, p.tEnd + 1700, s) * 0.8);
        } else {
          // Walk in with the bowler; back up once it is hit.
          x.goal.multiplyScalar(1 - (2.2 / n) * smooth(-100, p.tContact, s) * (1 - smooth(p.tEnd - 200, p.tEnd + 900, s)));
          if (p.signal === 'out' && n < 40) {
            const w = smooth(p.tStop + 200, p.tEnd + 900, s) * 0.34;
            x.goal.x = lerp(x.goal.x, 3.5, w); x.goal.z = lerp(x.goal.z, -9, w);
          }
        }
      }
    }
    a[UMPIRE].goal.set(-1.05, 0, -STUMPS_Z - 2.6);
    a[SQUARE_LEG].goal.set(-23 * m, 0, CREASE_Z);
  }

  private place(hard: boolean): void {
    this.goals(this.plan, 0);
    if (hard) for (const x of this.a) { x.at.copy(x.goal); x.prev.copy(x.goal); x.yaw = Math.atan2(-x.at.x, 9 - x.at.z); }
    this.a[0].yaw = this.a[1].yaw = Math.PI; this.a[1].yaw = 0.2;
  }

  /** `ball` is where the ball is now, so that heads and bodies follow it. */
  update(ball: Vector3 | null, s: number, dt: number): void {
    const p = this.plan;
    this.clock += dt;
    this.goals(p, s);
    // Finish the previous ball gracefully: whatever distance was left melts away in the run-up.
    const melt = p ? 1 - smooth(0, 420, s) : 0;
    for (let i = 0; i < PEOPLE; i++) {
      const x = this.a[i];
      x.at.copy(x.goal).addScaledVector(x.slip, melt);
      if (dt > 0) {
        const v = Math.hypot(x.at.x - x.prev.x, x.at.z - x.prev.z) / dt;
        x.speed += (Math.min(v, 11) - x.speed) * (1 - Math.exp(-dt * 16));
        x.phase += Math.min(x.speed, 9.5) * dt * 2.1;
      }
      x.snap = 13; x.planted = false; x.lift = 0;
      this.idle(i, x, ball);
    }
    if (p) { this.bat(p, s); this.bowl(p, s); this.field(p, s); this.umpires(p, s); }
    else this.bat(null, 0);
    for (let i = 0; i < PEOPLE; i++) this.finish(i, dt);
    if (s < RELEASE) this.releasePoint.copy(this.bowlingHand);
    if (p && s < p.tThrow) this.throwPoint.copy(this.fieldingHand);
    this.figures.upload();
  }

  private idle(i: number, x: Actor, ball: Vector3 | null): void {
    // Breathing and a slow shift of weight, different for everyone.
    const t = this.still ? 0 : this.clock, w = Math.sin(t * 0.8 + i * 2.1), br = Math.sin(t * 1.9 + i);
    x.want.set(i === UMPIRE || i === SQUARE_LEG ? P.stand : i % 3 === 1 ? P.handsOnHips : P.stand);
    x.want[0] += w * 0.025; x.want[3] += w * 0.012; x.want[4] += br * 0.006; x.want[7] += br * 0.006;
    const target = ball && this.plan ? ball : null;
    const tx = target ? target.x : 0, tz = target ? target.z : CREASE_Z;
    if (Math.hypot(tx - x.at.x, tz - x.at.z) > 0.8) x.yawGoal = Math.atan2(tx - x.at.x, tz - x.at.z);
    if (i >= FIRST_FIELDER && i < UMPIRE) mixPose(x.want, P.ready, 0.18 + 0.14 * Math.sin(t * 0.5 + i));
  }

  private bat(p: Plan | null, s: number): void {
    const b = this.a[this.striker], n = this.a[this.striker ^ 1];
    // Non-striker: relaxed, bat in hand, moving up with the bowler.
    n.want.set(P.atEase); n.yawGoal = 0.35;
    if (!p) {
      b.want.set(P.stance); b.yawGoal = Math.PI; b.planted = true;
      const tap = Math.max(0, Math.sin(this.clock * 2.6)) * 0.05;
      b.want[25] += 0; b.want[10] += tap; b.want[13] += tap;
      return;
    }
    const running = p.runs > 0 || p.kind === 'runout';
    const c = p.tContact;
    b.yawGoal = Math.PI;
    b.planted = s < c + 260 || !running;
    // Ball in the batter's own space, so the bat can be aimed at it.
    const cos = Math.cos(Math.PI);
    const root = b.at;
    const lx = ((p.contact.x - root.x) / FIG) * cos * p.mirror, lz = -(p.contact.z - root.z) / FIG, ly = p.contact.y / FIG;
    const w = b.want;
    w.set(P.stance);
    if (p.kind === 'leave' && p.stroke !== 'defend') {
      mixPose(w, P.backlift, smooth(80, RELEASE + 60, s));
      mixPose(w, P.leave, smooth(RELEASE + 90, c - 60, s));
      mixPose(w, P.stance, smooth(c + 500, c + 900, s));
      b.snap = 26;
      return;
    }
    mixPose(w, P.backlift, smooth(60, RELEASE + 90, s));
    const miss = p.kind === 'bowled' || p.kind === 'stumped' || p.kind === 'lbw';
    // A batter who misses plays outside the line.
    P.impact(batting, p.stroke, lx - (miss ? 0.26 : 0), ly, miss ? 0.62 : Math.max(0.25, lz));
    const swing = smooth(c - 150, c - 4, s);
    mixPose(w, batting, swing);
    if (s > c) {
      tmp.set(batting);
      P.followThrough(tmp, p.stroke, p.off);
      mixPose(w, tmp, smooth(c + 6, c + (p.stroke === 'defend' ? 120 : 230), s));
    }
    b.snap = s > c - 170 && s < c + 260 ? 90 : 22;
    if (p.signal === 'out') {
      mixPose(w, P.headDown, smooth(p.tStop + 200, p.tStop + 620, s));
      if (s > p.tStop + 620) { b.planted = false; b.yawGoal = Math.PI * 0.5 * p.mirror; }
    } else if (!running) {
      mixPose(w, P.atEase, smooth(c + 1100, c + 1600, s));
      mixPose(w, P.stance, smooth(p.tEnd - 150, p.tEnd + 250, s));
    } else if (s > c + 260) { w.set(P.atEase); b.snap = 18; }
    if (p.boundary && s > c + 600) {
      // Six: watch it go. Four: walk down the pitch and tap the glove.
      const l = p.kind === 'six' ? 1 : 0.5;
      w[23] = 0; b.yawGoal = Math.PI - clamp(p.off * p.mirror * (Math.PI / 180), -1.6, 1.6) * l * (1 - smooth(p.tEnd - 200, p.tEnd + 100, s));
    }
  }

  private bowl(p: Plan, s: number): void {
    const b = this.a[BOWLER], x = b.want;
    const t = s - RELEASE;
    if (t > -190 && t < 420) {
      P.bowling(tmp, t);
      if (t > 230) mixPose(tmp, x, smooth(230, 420, t));
      x.set(tmp); b.snap = 120; b.planted = true; b.yawGoal = 0;
    } else if (s <= RELEASE) b.yawGoal = 0;
    if (p.signal === 'out' && t > 420) {
      const w = smooth(p.tStop + 20, p.tStop + 240, s);
      if (p.kind === 'lbw') {
        // Appeal first, celebrate when the finger goes up.
        mixPose(x, P.armsUp, smooth(p.tContact + 60, p.tContact + 220, s)); b.yawGoal = s < p.tContact + 750 ? Math.PI : 0.4;
      } else mixPose(x, P.aeroplane, w);
      if (w > 0.5) { b.lift = Math.abs(Math.sin(s * 0.011)) * 0.12; b.snap = 20; }
    } else if (p.boundary && t > 700 && s < p.tEnd - 200) mixPose(x, P.handsOnHips, 1);
    if (p.fielder === BOWLER) this.gather(b, p, s);
  }

  /** Ready, reach, pick up and throw: shared by whoever fields the ball. */
  private gather(x: Actor, p: Plan, s: number): void {
    if (p.boundary) return;
    if (p.kind === 'caught') {
      const low = p.length < 14;
      const w = smooth(p.tStop - 260, p.tStop - 40, s);
      mixPose(x.want, low ? P.collect : P.catchHigh, w); x.snap = w > 0 ? 34 : 13;
      if (s > p.tStop - 200) x.planted = true;
      const joy = smooth(p.tStop + 220, p.tStop + 420, s);
      mixPose(x.want, P.armsUp, joy);
      if (joy > 0.5) x.lift = Math.abs(Math.sin((s - p.tStop) * 0.010)) * 0.30;
      return;
    }
    const down = smooth(p.tStop - 180, p.tStop - 10, s);
    if (down > 0) { mixPose(x.want, P.pickUp, down); x.snap = 34; x.planted = s < p.tThrow + 260; }
    if (p.throws) {
      mixPose(x.want, P.throwBack, smooth(p.tStop + 70, p.tThrow - 50, s));
      mixPose(x.want, P.throwRelease, smooth(p.tThrow - 50, p.tThrow + 40, s));
      if (s > p.tStop + 60) x.yawGoal = Math.atan2(p.throwTo.x - x.at.x, p.throwTo.z - x.at.z);
    }
    mixPose(x.want, P.stand, smooth(p.tStop + 480, p.tStop + 760, s));
  }

  private field(p: Plan, s: number): void {
    const k = this.a[KEEPER];
    if (s < p.tContact + 80) { k.want.set(P.keeperCrouch); mixPose(k.want, P.collect, smooth(p.tContact - 190, p.tContact, s)); k.snap = 20; k.yawGoal = Math.PI; k.planted = true; }
    if (p.fielder === KEEPER) {
      if (p.kind === 'leave' || p.kind === 'stumped') {
        const w = smooth(p.tContact - 160, p.tStop - 10, s);
        mixPose(k.want, P.collect, w); k.planted = true; k.snap = 34; k.yawGoal = Math.PI;
        // Gloves go to the ball.
        const gx = -(p.end.x - k.at.x) / FIG, gy = p.end.y / FIG;
        k.want[9] = gx + 0.06; k.want[12] = gx - 0.06;
        k.want[10] = k.want[13] = lerp(k.want[10], gy, w);
        if (p.kind === 'stumped') { mixPose(k.want, P.pickUp, 0.35 * smooth(p.tStop, p.tStop + 80, s)); mixPose(k.want, P.armsUp, smooth(p.tStop + 260, p.tStop + 480, s)); }
        else mixPose(k.want, P.stand, smooth(p.tStop + 380, p.tStop + 760, s));
      } else this.gather(k, p, s);
    } else if (p.throws && s > p.tThrow - 100 && s < p.tBack + 260) { mixPose(k.want, P.collect, 1); k.planted = true; k.snap = 24; }
    for (let i = FIRST_FIELDER; i < UMPIRE; i++) {
      const x = this.a[i];
      if (s < p.tContact + 200) mixPose(x.want, P.ready, smooth(RELEASE - 120, RELEASE + 120, s) * 0.92);
      if (i === p.fielder) this.gather(x, p, s);
      if (p.signal === 'out' && i !== p.fielder) {
        const d = (i % 4) * 70, w = smooth(p.tStop + 120 + d, p.tStop + 330 + d, s) * (1 - smooth(p.tEnd + 300, p.tEnd + 700, s));
        mixPose(x.want, P.armsUp, w); if (w > 0.5) x.lift = Math.abs(Math.sin(s * 0.0095 + i)) * 0.16;
      } else if (p.kind === 'four' && i === p.fielder && s > p.tStop) mixPose(x.want, P.handsOnHips, smooth(p.tStop, p.tStop + 300, s));
    }
    if (p.signal === 'out' && p.fielder !== KEEPER) { const w = smooth(p.tStop + 90, p.tStop + 300, s) * (1 - smooth(p.tEnd + 300, p.tEnd + 700, s)); mixPose(k.want, P.armsUp, w); if (w > 0.5) { k.lift = Math.abs(Math.sin(s * 0.0095)) * 0.18; k.planted = true; } }

  }

  private umpires(p: Plan, s: number): void {
    const u = this.a[UMPIRE];
    if (!p.signal) return;
    const t0 = p.signal === 'out' ? p.tStop + (p.kind === 'lbw' ? 520 : 330) : p.signal === 'wide' ? p.tStop + 160 : p.tStop - 260;
    const w = smooth(t0, t0 + 200, s) * (1 - smooth(p.tEnd + 250, p.tEnd + 500, s));
    if (w <= 0) return;
    if (p.signal === 'four') { P.signalFour(tmp, s / 1000); mixPose(u.want, tmp, w); }
    else mixPose(u.want, p.signal === 'six' ? P.signalSix : p.signal === 'out' ? P.signalOut : P.signalWide, w);
    u.snap = 26;
  }

  /** Blend towards the wanted pose, add the running cycle, write the bones. */
  private finish(i: number, dt: number): void {
    const x = this.a[i];
    if (!x.planted && x.speed > 0.7) {
      P.run(tmp, x.phase, x.speed, i < 2);
      mixPose(x.want, tmp, smooth(0.7, 2.6, x.speed) * (x.lift > 0 ? 0.5 : 1));
      x.snap = Math.max(x.snap, 26);
      const dx = x.at.x - x.prev.x, dz = x.at.z - x.prev.z;
      if (x.speed > 2 && dx * dx + dz * dz > 1e-7) x.yawGoal = Math.atan2(dx, dz);
    }
    const k = dt > 0 ? 1 - Math.exp(-dt * x.snap) : 1;
    mixPose(x.pose, x.want, k);
    x.yaw += wrapAngle(x.yawGoal - x.yaw) * (dt > 0 ? 1 - Math.exp(-dt * 13) : 1);
    x.prev.copy(x.at);
    this.figures.solve(i, x.pose, x.at.x, x.lift * FIG, x.at.z, x.yaw, x.mirror);
    if (i === BOWLER) this.figures.hand('R', this.bowlingHand);
    if (this.plan && i === this.plan.fielder) this.figures.hand('R', this.fieldingHand);
  }

  dispose(): void { this.figures.dispose(); }
}
